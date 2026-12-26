import { beforeEach, describe, expect, it } from 'bun:test';
import type { Locale } from '#lib/i18n/locales.js';
import { note } from '#lib/server/db/schema/index.js';
import { createServices } from '#lib/server/services/app-services.js';
import { changeSetCommands as add, changeSetDb } from '#lib/server/domain/testing/change-set-db.js';
import { answerOf, formOf, MEMBER, routeEvent } from '#lib/server/testing/index.js';
import { actions } from './+page.server';

// Home's change sets: the edge checks the shape, the use-cases decide (docs/dev/02 §2.28.5).

const SET = '01ARZ3NDEKTSV4RRFFQ69G5FAV';

let world: ReturnType<typeof changeSetDb>;
beforeEach(() => {
	world = changeSetDb(createServices);
});

type Sent = { command: ReturnType<typeof add.note | typeof add.date>; expect: string | null };

/** A command as the preview sends it: with a ULID, here told apart by `n`. */
const item = (command: Sent['command'], n = 0): Sent => ({
	command: { ...command, id: `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, '0')}` },
	expect: null
});

function post(
	action: 'applyChangeSet' | 'undoChangeSet',
	fields: Record<string, string>,
	{ user = MEMBER, locale = 'en' as Locale } = {}
) {
	const services = { changeSets: { changeSetDeps: world.deps } };
	const event = routeEvent<Parameters<NonNullable<(typeof actions)[typeof action]>>[0]>({
		services,
		user,
		locale,
		form: formOf(fields)
	});
	return answerOf(actions[action]!(event));
}

const apply = (items: unknown, id = SET) =>
	post('applyChangeSet', { id, items: JSON.stringify(items) });
const notes = () => world.db.select().from(note).all().length;
const applied = { kind: 'data', data: { status: 'applied', changeSetId: SET } } as const;

const unread = {
	kind: 'fail',
	status: 400,
	data: { changeSetError: 'Stella could not read what was sent. Save it again as new.' }
} as const;

describe('applyChangeSet', () => {
	it("applyChangeSet answers applied with the set's id", async () => {
		expect(await apply([item(add.note())])).toEqual(applied);
		expect(notes()).toBe(1);
	});

	it('a stale item answers stale and nothing is written', async () => {
		const stale = { ...item(add.note()), expect: 'Plays the flute' };
		expect(await apply([stale])).toEqual({
			kind: 'data',
			data: { status: 'stale', items: [{ index: 0, current: null }] }
		});
		expect(notes()).toBe(0);
	});

	it('a refused item answers refused with the said reason', async () => {
		expect(await apply([item(add.note()), item(add.date('2026-02-30'), 1)])).toEqual({
			kind: 'data',
			data: {
				status: 'refused',
				index: 1,
				reason: 'There is no such day in the calendar: 2026-02-30.'
			}
		});
		expect(notes()).toBe(0);
	});

	it('30 items are applied', async () => {
		const items = Array.from({ length: 30 }, (_, n) => item(add.note(`Note ${n}`), n));
		expect(await apply(items)).toEqual(applied);
		expect(notes()).toBe(30);
	});

	it("a refused item's reason is in the reader's language", async () => {
		const items = JSON.stringify([item(add.date('2026-02-30'))]);
		expect(await post('applyChangeSet', { id: SET, items }, { locale: 'de' })).toEqual({
			kind: 'data',
			data: {
				status: 'refused',
				index: 0,
				reason: 'Diesen Tag gibt es im Kalender nicht: 2026-02-30.'
			}
		});
	});

	it('31 items answer 400', async () => {
		const items = Array.from({ length: 31 }, () => item(add.note()));
		expect(await apply(items)).toEqual(unread);
		expect(notes()).toBe(0);
	});

	it('items that are not JSON answer 400', async () => {
		expect(await post('applyChangeSet', { id: SET, items: '[{' })).toEqual(unread);
	});

	it.each([
		['no expected value', [{ command: item(add.note()).command }]],
		['a command that is none', [{ command: { type: 'note.add' }, expect: null }]],
		['no list', item(add.note())]
	])('%s answers 400', async (_name, items) => {
		expect(await apply(items)).toEqual(unread);
		expect(notes()).toBe(0);
	});

	it('an id that is none answers 400', async () => {
		expect(await apply([item(add.note())], 'set-1')).toEqual(unread);
		expect(notes()).toBe(0);
	});

	it('double submit of one id answers the first result', async () => {
		await apply([item(add.note())]);
		expect(await apply([item(add.note())])).toEqual(applied);
		expect(notes()).toBe(1);
	});
});

describe('undoChangeSet', () => {
	const tooLate = (message: string) =>
		({ kind: 'fail', status: 409, data: { changeSetError: message } }) as const;

	it('undoChangeSet answers undone with what was kept', async () => {
		await apply([item(add.note())]);
		world.db.update(note).set({ body: 'Plays the flute' }).run();
		expect(await post('undoChangeSet', { id: SET })).toEqual({
			kind: 'data',
			data: {
				undone: true,
				kept: [{ index: 0, type: 'note.add', contactId: 'lea', title: 'Plays the cello' }]
			}
		});
		expect(notes()).toBe(1);
	});

	it("undo of another member's set answers 409 with the message", async () => {
		await apply([item(add.note())]);
		const other = { ...MEMBER, id: 'u2' };
		expect(await post('undoChangeSet', { id: SET }, { user: other })).toEqual(
			tooLate('This can no longer be undone')
		);
		expect(await post('undoChangeSet', { id: SET }, { user: other, locale: 'de' })).toEqual(
			tooLate('Das lässt sich nicht mehr zurücknehmen')
		);
		expect(notes()).toBe(1);
	});
});

describe('undoChangeSet with no id to read', () => {
	it.each([
		['a missing id', {}],
		['an id that is none', { id: 'set-1' }]
	] as [string, Record<string, string>][])('%s answers 400', async (_name, fields) => {
		expect(await post('undoChangeSet', fields)).toEqual(unread);
	});
});

describe('signed out', () => {
	it.each(['applyChangeSet', 'undoChangeSet'] as const)('%s redirects to login', async (action) => {
		const event = routeEvent<Parameters<NonNullable<(typeof actions)[typeof action]>>[0]>({
			services: {},
			user: null,
			form: formOf({ id: SET, items: '[]' })
		});
		expect(await answerOf(actions[action]!(event))).toEqual({
			kind: 'redirect',
			status: 302,
			location: '/login'
		});
	});
});

describe('a new person through the edge', () => {
	const payload = {
		...{ firstName: 'Yara', lastName: 'Stein', nickname: null, description: null },
		...{ howWeMet: null, metPlace: null, birthDate: null, birthYearEstimate: null },
		...{ gender: null, visibility: 'shared', isSelf: false }
	};
	const command = { id: SET, type: 'contact.add', issuedAt: 1, payload };

	it('keeps the key it is added under and answers the id it got', async () => {
		const answer = await apply([{ command, expect: null, as: 'new:yara stein' }]);
		expect(answer).toMatchObject({
			kind: 'data',
			data: { status: 'applied', added: { 'new:yara stein': expect.any(String) } }
		});
	});

	it('cannot read a key that is no text', async () => {
		expect(await apply([{ command, expect: null, as: 3 }])).toEqual(unread);
	});
});
