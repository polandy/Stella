import { beforeEach, describe, expect, it } from 'bun:test';
import type { Command } from '../../../commands/commands';
import { inEnglish } from '../../../i18n/phrase';
import * as schema from '../../db/schema';
import { createServices } from '../../services/app-services';
import { CommandFailedError } from '../commands/dispatch';
import { changeSetCommands as add, changeSetDb, commandWith } from '../testing/change-set-db';
import { applyChangeSet, type ChangeSetItem } from './change-sets';
import { CHANGE_SET_RETENTION_MS } from './store';

const actor = { userId: 'u1', householdId: 'h1', locale: 'en' as const };
const unread = 'Stella could not read what was sent. Save it again as new.';

let world: ReturnType<typeof changeSetDb>;
beforeEach(() => {
	world = changeSetDb(createServices);
});

/** Items that expect nothing on record. */
const fresh = (...commands: Command[]): ChangeSetItem[] =>
	commands.map((command) => ({ command, expect: null }));
const send = (items: ChangeSetItem[], id = 'set-1', as = actor) =>
	applyChangeSet(world.deps, as, { id, items });
const applied = { status: 'applied', changeSetId: 'set-1' } as const;

/** Compared as the member reads it, since two phrases never compare equal. */
async function expectRefused(run: ReturnType<typeof send>, index: number, reason: string) {
	const outcome = await run;
	if (outcome.status !== 'refused') throw new Error(`expected a refusal, got ${outcome.status}`);
	expect([outcome.index, inEnglish(outcome.reason)]).toEqual([index, reason]);
}

const { note, gift, todo, importantDate, contactField, changeSet, commandReceipt } = schema;
const rows = () =>
	[note, gift, todo, importantDate].map((table) => world.db.select().from(table).all().length);
const setIds = () =>
	Array.from(world.db.select({ id: changeSet.id }).from(changeSet).all(), ({ id }) => id);
const expectNothingWritten = () => expect([rows(), setIds()]).toEqual([[0, 0, 0, 0], []]);

describe('applyChangeSet', () => {
	it('three items are applied and all three records exist', async () => {
		expect(await send(fresh(add.note(), add.gift(), add.todo()))).toEqual(applied);
		expect(rows()).toEqual([1, 1, 1, 0]);
		const row = { memberId: 'u1', createdAt: world.clock.now(), inverse: [] };
		expect(await world.deps.changeSets.find('h1', 'set-1')).toMatchObject(row);
		expect(world.db.select().from(commandReceipt).all()).toEqual([]);
	});

	it('a third item refused leaves nothing of the first two', async () => {
		const run = send(fresh(add.note(), add.gift(), add.date('2026-02-30')));
		await expectRefused(run, 2, 'There is no such day in the calendar: 2026-02-30.');
		expectNothingWritten();
		expect(await send(fresh(add.note(), add.date('2026-02-28')))).toEqual(applied);
		expect(rows()).toEqual([1, 0, 0, 1]);
	});

	it('a failure that is no refusal is thrown, names its command and writes nothing', async () => {
		const cause = new Error('disk full');
		world.deps.handlers['gift.add'] = () => Promise.reject(cause);
		const err = await send(fresh(add.note(), add.gift())).catch((thrown: unknown) => thrown);
		expect(err).toBeInstanceOf(CommandFailedError);
		expect(err).toMatchObject({ commandType: 'gift.add', cause });
		expectNothingWritten();
	});

	it('a stale birthday writes nothing and returns the current value', async () => {
		await world.deps.handlers['contact.birthEstimate'](actor, add.birthYear('2019').payload);
		const run = send(fresh(add.note(), add.birthday('2018-03-04')));
		expect(await run).toEqual({ status: 'stale', items: [{ index: 1, current: '2019' }] });
		expectNothingWritten();
	});

	it('every stale item is listed, a value gone meanwhile as null', async () => {
		await world.deps.handlers['todo.add'](actor, add.todo().payload);
		const school = { command: add.school(), expect: '1. Klasse (2025/26)' };
		const there = { index: 2, current: 'Send the recipe' };
		const run = send([school, ...fresh(add.note(), add.todo())]);
		expect(await run).toEqual({ status: 'stale', items: [{ index: 0, current: null }, there] });
	});

	it('a value still as the preview showed it is replaced, by the later of two items', async () => {
		const before = '1. Klasse (2025/26)';
		await world.deps.handlers['field.add'](actor, add.school(before).payload);
		const items = [add.school(), add.school('3. Klasse (2027/28)')];
		expect(await send(items.map((command) => ({ command, expect: before })))).toEqual(applied);
		const fields = world.db.select({ value: contactField.value }).from(contactField).all();
		expect(fields).toEqual([{ value: '3. Klasse (2027/28)' }]);
	});

	it('the same id twice returns the first result and writes once', async () => {
		expect(await send(fresh(add.note()))).toEqual(applied);
		expect(await send(fresh(add.note()))).toEqual(applied);
		// Even past the day, before any later set has pruned it.
		world.clock.advance(CHANGE_SET_RETENTION_MS + 1);
		expect(await send(fresh(add.gift()))).toEqual(applied);
		expect(rows()).toEqual([1, 0, 0, 0]);
	});

	it('an id another member used is refused, not answered with their set', async () => {
		await send(fresh(add.note()));
		const run = send(fresh(add.gift()), 'set-1', { ...actor, userId: 'u2' });
		const taken = 'This was already sent as something else. Save it again as new.';
		await expectRefused(run, 0, taken);
		expect(rows()).toEqual([1, 0, 0, 0]);
	});

	it('a mention that could be two people is refused by its note, not thrown', async () => {
		const twin = { id: 'lea2', householdId: 'h1', createdBy: 'u1', displayName: 'Lea' };
		world.db.insert(schema.contact).values(twin).run();
		const run = send(fresh(add.gift(), add.note('Plays with @Lea')));
		const leas = 'Lea (Nothing yet to tell them apart), Lea (Nothing yet to tell them apart)';
		const pick = 'Pick the one you mean from the list that opens when you type @.';
		await expectRefused(run, 1, `@Lea could be 2 people: ${leas}. ${pick}`);
		expectNothingWritten();
	});

	it('30 items pass, 31 are refused', async () => {
		await expectRefused(send([]), 0, unread);
		const notes = (count: number) =>
			fresh(...Array.from({ length: count }, (_, i) => add.note(`Fact ${i}`)));
		await expectRefused(send(notes(31)), 30, unread);
		expectNothingWritten();
		expect((await send(notes(30))).status).toBe('applied');
		expect(rows()).toEqual([30, 0, 0, 0]);
		// The size limit holds for a repeated id too.
		await expectRefused(send(notes(31)), 30, unread);
	});

	it('a command type without an expectation is refused', async () => {
		const remove = commandWith('todo.remove', { contactId: 'lea', todoId: 't1' });
		await expectRefused(send(fresh(add.note(), remove)), 1, unread);
		expectNothingWritten();
	});

	it('writing a set drops a day-old one', async () => {
		await send(fresh(add.note()), 'old');
		world.clock.advance(1);
		await send(fresh(add.gift()), 'on-the-line');
		world.clock.advance(CHANGE_SET_RETENTION_MS);
		await send(fresh(add.todo()), 'new');
		expect(setIds().toSorted()).toEqual(['new', 'on-the-line']);
	});
});
