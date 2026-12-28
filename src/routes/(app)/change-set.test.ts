import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { createTranslator } from '#lib/i18n/translate.js';
import type { Locale } from '#lib/i18n/locales.js';
import { NO_RECORDS, countsValue } from '#lib/commands/record-counts.js';
import * as schema from '#lib/server/db/schema/index.js';
import { demoServicesWiring } from '#lib/server/testing/demo-services.js';
import { createServices } from '#lib/server/services/app-services.js';
import { changeSetCommands as add, changeSetDb } from '#lib/server/domain/testing/change-set-db.js';
import { answerOf, formOf, MEMBER, routeEvent } from '#lib/server/testing/index.js';
import { seedMemberSurprise } from '#lib/server/testing/member-surprise.js';
import { actions } from './+page.server';

// Home's change sets: the edge checks the shape, the use-cases decide (docs/dev/02 §2.28.5).

const { note } = schema;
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

describe('applyAlone', () => {
	const household = { householdId: 'demo-household' };
	const ADMIN = { ...MEMBER, ...household, id: 'demo-user-admin', role: 'admin' as const };
	const { contact, contactTag, tag } = schema;
	const counts = { ...NO_RECORDS, note: 1, tag: 1 };
	type Action = NonNullable<(typeof actions)[string]>;
	let wiring: ReturnType<typeof demoServicesWiring>;
	let services: ReturnType<typeof createServices>;
	beforeEach(() => {
		wiring = demoServicesWiring();
		services = createServices(wiring);
		const own = { ...household, createdBy: ADMIN.id };
		wiring.db
			.insert(contact)
			.values([
				{ id: 'lea', ...own, displayName: 'Lea' },
				{ id: 'ben', ...own, displayName: 'Ben' },
				{ id: 'secret', ...own, displayName: 'Secret', visibility: 'private' }
			])
			.run();
		wiring.db
			.insert(note)
			.values({ id: 'n1', contactId: 'lea', createdBy: ADMIN.id, body: 'Cello' })
			.run();
		wiring.db
			.insert(tag)
			.values({ id: 't1', ...household, name: 'only-lea' })
			.run();
		wiring.db.insert(contactTag).values({ contactId: 'lea', tagId: 't1' }).run();
	});

	const remove = (payload: object = { contactId: 'lea', counts }) => ({
		id: SET,
		type: 'contact.remove',
		issuedAt: 1,
		payload
	});
	const merge = (payload: object) => ({
		id: SET,
		type: 'contact.merge',
		issuedAt: 1,
		payload: { contactId: 'ben', mergedId: 'lea', counts, ...payload }
	});
	const send = (command: object, { user = ADMIN as typeof MEMBER, locale = 'en' as Locale } = {}) =>
		answerOf(
			actions['applyAlone']!(
				routeEvent<Parameters<Action>[0]>({
					services,
					user,
					locale,
					form: formOf({ id: SET, command: JSON.stringify(command) })
				})
			)
		);
	const isThere = (id: string) =>
		wiring.db
			.select()
			.from(contact)
			.all()
			.some((one) => one.id === id);
	const refused = (reason: string) =>
		({ kind: 'data', data: { status: 'refused', index: 0, reason } }) as const;

	it('deletes a person with their orphaned tag, and answers as a set does', async () => {
		expect(await send(remove())).toEqual(applied);
		expect(isThere('lea')).toBe(false);
		const tags = wiring.db
			.select()
			.from(tag)
			.all()
			.map((one) => one.name);
		expect(tags).not.toContain('only-lea');
		// Sent again after a lost answer, it is recognised.
		expect(await send(remove())).toEqual(applied);
	});

	it('has no undo', async () => {
		await send(remove());
		const event = routeEvent<Parameters<Action>[0]>({
			services,
			user: ADMIN,
			form: formOf({ id: SET })
		});
		expect(await answerOf(actions['undoChangeSet']!(event))).toEqual({
			kind: 'fail',
			status: 409,
			data: { changeSetError: 'This can no longer be undone' }
		});
		expect(isThere('lea')).toBe(false);
	});

	it.each([
		['a delete', () => remove()],
		['a merge', () => merge({})]
	])('%s does nothing once the counts changed, and answers the new ones', async (_name, sent) => {
		wiring.db
			.insert(note)
			.values({ id: 'n2', contactId: 'lea', createdBy: ADMIN.id, body: 'Flute' })
			.run();
		expect(await send(sent())).toEqual({
			kind: 'data',
			data: {
				status: 'stale',
				items: [{ index: 0, current: countsValue({ ...counts, note: 2 }) }]
			}
		});
		expect(isThere('lea')).toBe(true);
	});

	it('merges the one into the other, their note coming across', async () => {
		expect(await send(merge({}))).toEqual(applied);
		expect(isThere('lea')).toBe(false);
		expect(
			wiring.db
				.select()
				.from(note)
				.all()
				.find((one) => one.id === 'n1')?.contactId
		).toBe('ben');
	});

	it('takes a private person into a shared one only once confirmed, and never the other way', async () => {
		const secret = { mergedId: 'secret', counts: NO_RECORDS };
		expect(await send(merge(secret))).toMatchObject({
			data: { status: 'refused', reason: expect.stringContaining('Secret') }
		});
		expect(isThere('secret')).toBe(true);
		expect(await send(merge({ contactId: 'secret', confirmReveal: true }))).toMatchObject({
			data: { status: 'refused', reason: expect.stringContaining('Secret') }
		});
		expect(isThere('lea')).toBe(true);
		expect(await send(merge({ ...secret, confirmReveal: true }))).toEqual(applied);
		expect(isThere('secret')).toBe(false);
	});

	it('is an admin’s, said in the member’s language', async () => {
		const user = { ...ADMIN, role: 'member' as const };
		expect(await send(remove(), { user })).toEqual(refused('Only an admin can do this.'));
		expect(await send(merge({}), { user, locale: 'de' })).toEqual(
			refused('Das kann nur ein Admin.')
		);
		expect(isThere('lea')).toBe(true);
	});

	it('never takes the member’s own person away, though another may be merged into them', async () => {
		const user = { ...ADMIN, selfContactId: 'lea' };
		const own = refused('You can’t remove yourself. Another admin can.');
		expect(await send(remove(), { user })).toEqual(own);
		expect(await send(merge({}), { user })).toEqual(own);
		expect(isThere('lea')).toBe(true);
		const into = merge({ contactId: 'lea', mergedId: 'ben', counts: NO_RECORDS });
		expect(await send(into, { user })).toEqual(applied);
	});

	describe('on a member’s own person in a surprise (§2.25.11)', () => {
		beforeEach(() => {
			seedMemberSurprise(wiring.db, { ...household, createdBy: ADMIN.id }, ['lea', 'ben']);
		});
		const withGift = { ...counts, giftIdea: 1 };
		const gifts = () =>
			wiring.db
				.select()
				.from(schema.gift)
				.all()
				.filter((one) => one.groupId === 'surprise')
				.map((one) => [one.id, one.contactId])
				.sort();

		it('refuses the delete that would give it away, and says why', async () => {
			expect(await send(remove({ contactId: 'lea', counts: withGift }))).toEqual(
				refused(createTranslator('en')('errors.contact.surpriseStays'))
			);
			expect(isThere('lea')).toBe(true);
			expect(gifts()).toHaveLength(2);
		});

		it('merges, keeping the second idea in the group it is hidden from a member by', async () => {
			wiring.db
				.insert(schema.gift)
				.values({
					id: 'gift-secret',
					contactId: 'secret',
					createdBy: ADMIN.id,
					state: 'idea',
					title: 'Puzzle',
					groupId: 'surprise',
					hiddenFromRecipient: 1
				})
				.run();
			wiring.db
				.update(schema.user)
				.set({ selfContactId: 'secret' })
				.where(eq(schema.user.id, 'surprised'))
				.run();
			expect(await send(merge({ counts: withGift }))).toEqual(applied);
			expect(gifts()).toEqual([
				['gift-ben', 'ben'],
				['gift-lea', 'ben'],
				['gift-secret', 'secret']
			]);
		});
	});

	it.each([
		['without the counts shown', () => remove({ contactId: 'lea' })],
		['another command', () => ({ ...remove(), type: 'contact.archive' })],
		['no command', () => ({ type: 'contact.remove' })]
	])('answers 400 %s', async (_name, sent) => {
		expect(await send(sent())).toEqual(unread);
		expect(isThere('lea')).toBe(true);
	});

	it('is the only way: neither goes into a set', async () => {
		for (const command of [remove(), merge({})]) {
			const event = routeEvent<Parameters<Action>[0]>({
				services,
				user: ADMIN,
				form: formOf({ id: SET, items: JSON.stringify([{ command, expect: null }]) })
			});
			expect(await answerOf(actions['applyChangeSet']!(event))).toMatchObject({
				data: { status: 'refused', index: 0 }
			});
		}
		expect(isThere('lea')).toBe(true);
	});

	it('signed out redirects to login', async () => {
		expect(await send(remove(), { user: null as never })).toMatchObject({
			kind: 'redirect',
			location: '/login'
		});
	});
});
