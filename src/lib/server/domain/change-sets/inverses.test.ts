import { beforeEach, describe, expect, it } from 'bun:test';
import type { Command, CommandType } from '../../../commands/commands';
import { ITEM_KINDS } from '../../../assistant/proposals';
import { WRITE_TOOLS } from '../../../assistant/tools';
import { writeCommandOf } from '../../../assistant/writes';
import * as schema from '../../db/schema';
import { createServices } from '../../services/app-services';
import { changeSetCommands as add, changeSetDb, commandWith } from '../testing/change-set-db';
import { applyChangeSet, undoChangeSet, type ChangeSetItem, type UndoOutcome } from './change-sets';
import { currentValue } from './expectations';
import { isInvertible } from './inverses';

const actor = { userId: 'u1', householdId: 'h1', locale: 'en' as const };
const { note, noteMention, gift, giftCoGiver, todo, importantDate, activityIdea } = schema;
const { contactField, contact, activityLog } = schema;

let world: ReturnType<typeof changeSetDb>;
beforeEach(() => {
	world = changeSetDb(createServices);
});

/** Applied an hour after what was there, so a time not put back shows. */
async function apply(...items: ChangeSetItem[]) {
	world.clock.advance(3_600_000);
	const outcome = await applyChangeSet(world.deps, actor, { id: 'set-1', items });
	expect(outcome).toEqual({ status: 'applied', changeSetId: 'set-1' });
}
const fresh = (command: Command): ChangeSetItem => ({ command, expect: null });

/** Takes the set back an hour later. */
function undo() {
	world.clock.advance(3_600_000);
	return undoChangeSet(world.deps, actor, { id: 'set-1' });
}
const undone: UndoOutcome = { status: 'undone', kept: [] };

const all = {
	note: () => world.db.select().from(note).all(),
	gift: () => world.db.select().from(gift).all(),
	todo: () => world.db.select().from(todo).all(),
	date: () => world.db.select().from(importantDate).all(),
	plan: () => world.db.select().from(activityIdea).all(),
	field: () => world.db.select().from(contactField).all(),
	contact: () => world.db.select().from(contact).all()
};
const everything = () => Object.values(all).map((read) => read());

const YESTERDAY = Date.UTC(2026, 11, 22);
const oldTimes = { createdAt: YESTERDAY, updatedAt: YESTERDAY + 1 };
const insertBirthday = (row: Partial<typeof importantDate.$inferInsert> = {}) =>
	world.db
		.insert(importantDate)
		.values({ id: 'old', contactId: 'lea', kind: 'birthday', date: '--03-04', ...oldTimes, ...row })
		.run();
const setBorn = (birthDate: string, birthDatePrecision: 'year' | 'age') =>
	world.db
		.update(contact)
		.set({ birthDate, birthDatePrecision, ...oldTimes })
		.run();

describe('what takes a set back', () => {
	it.each([
		['note', add.note()],
		['gift', add.gift()],
		['gift', add.gift('Book', '2026-12-24')],
		['todo', add.todo()],
		['date', add.date()],
		['date', add.birthday('--03-04')],
		['plan', add.plan()],
		['field', add.school()]
	] as const)('undo of an added %s removes it', async (kind, command) => {
		const before = everything();
		await apply(fresh(command));
		expect(all[kind]()).toHaveLength(1);
		expect(await undo()).toEqual(undone);
		expect(everything()).toEqual(before);
	});

	it('undo of an added birth year removes it', async () => {
		await apply(fresh(add.birthYear('2019')));
		expect(all.contact()).toMatchObject([{ birthDate: '2019', birthDatePrecision: 'age' }]);
		expect(await undo()).toEqual(undone);
		expect(all.contact()).toMatchObject([{ birthDate: null, birthDatePrecision: 'full' }]);
	});

	it('an added record goes with its mentions and givers, and no notice is written', async () => {
		const tom = { id: 'tom', householdId: 'h1', createdBy: 'u1', displayName: 'Tom' };
		world.db.insert(contact).values(tom).run();
		const book = add.gift('Book', '2026-12-24');
		const givers = { giver: { household: true as const }, coGivers: [{ contactId: 'tom' }] };
		const fromUs = commandWith('gift.add', { ...book.payload, ...givers });
		await apply(fresh(add.note('Plays with @Tom')), fresh(fromUs));
		const links = () =>
			[noteMention, giftCoGiver, activityLog].map(
				(table) => world.db.select().from(table).all().length
			);
		expect(links()).toEqual([1, 1, 0]);
		// The giver's new name is no change to the gift.
		world.db.update(contact).set({ displayName: 'Thomas' }).run();
		expect(await undo()).toEqual(undone);
		expect([links(), all.note(), all.gift()]).toEqual([[0, 0, 0], [], []]);
	});

	it.each(['year', 'age'] as const)(
		'contact.birthEstimate over a birth year (%s): undo puts the old value back with its id, author, times and visibility',
		async (precision) => {
			setBorn('2018', precision);
			const before = all.contact();
			await apply({ command: add.birthYear('2019'), expect: '2018' });
			expect(all.contact()).not.toEqual(before);
			expect(await undo()).toEqual(undone);
			const [row] = all.contact();
			expect(row?.id).toBe('lea');
			expect(row?.createdBy).toBe('u1');
			expect(row?.createdAt).toBe(YESTERDAY);
			expect(row?.updatedAt).toBe(YESTERDAY + 1);
			expect(row?.visibility).toBe('shared');
			expect([row?.birthDate, row?.birthDatePrecision]).toEqual(['2018', precision]);
			expect(all.contact()).toEqual(before);
		}
	);

	it('field.add over a school: undo puts the old value back with its id, author, times and visibility', async () => {
		const old = { id: 'old', contactId: 'lea', kind: 'school' as const, value: '1. Klasse' };
		const rest = { label: 'Primar', meta: 'm', sortOrder: 3, ...oldTimes };
		world.db
			.insert(contactField)
			.values({ ...old, ...rest })
			.run();
		const person = all.contact();
		await apply({ command: add.school(), expect: '1. Klasse' });
		expect(all.field()).toMatchObject([{ value: '2. Klasse (2026/27)' }]);
		expect(await undo()).toEqual(undone);
		const [row] = all.field();
		expect(row?.id).toBe('old');
		expect(row?.createdAt).toBe(YESTERDAY);
		expect(row?.updatedAt).toBe(YESTERDAY + 1);
		expect(all.field()).toEqual([{ ...old, ...rest }]);
		// A field has no author or visibility of its own: its person's are its.
		expect(all.contact()).toEqual(person);
	});

	it('date.add over a muted birthday and a birth year: undo puts both back as they were', async () => {
		insertBirthday({ remind: 0 });
		setBorn('2018', 'age');
		const before = everything();
		await apply({ command: add.birthday('2019-03-05'), expect: '--03-04' });
		expect(all.date()).toMatchObject([{ date: '2019-03-05', remind: 0 }]);
		expect(all.contact()).toMatchObject([{ birthDate: null }]);
		expect(await undo()).toEqual(undone);
		expect(everything()).toEqual(before);
	});

	it('a value two items of one set replaced comes back to the first', async () => {
		await world.deps.handlers['field.add'](actor, add.school('1. Klasse').payload);
		const before = everything();
		const items = [add.school('2. Klasse'), add.school('3. Klasse')];
		await apply(...items.map((command) => ({ command, expect: '1. Klasse' })));
		expect(await undo()).toEqual(undone);
		expect(everything()).toEqual(before);
	});

	it('a person changed otherwise since gets the old year, but not the old time', async () => {
		setBorn('2018', 'age');
		await apply({ command: add.birthYear('2019'), expect: '2018' });
		world.clock.advance(1);
		const updatedAt = world.clock.now();
		world.db.update(contact).set({ displayName: 'Lea M.', updatedAt }).run();
		expect(await undo()).toEqual(undone);
		const now = { displayName: 'Lea M.', birthDate: '2018', updatedAt: world.clock.now() };
		expect(all.contact()).toMatchObject([now]);
	});
});

const person = { personId: 'lea' };
/** Arguments each write tool turns into a command; a new tool without an entry fails the test. */
const CALLS: Record<string, Record<string, unknown>[]> = {
	add_moment: [{ ...person, text: 'Zoo' }],
	add_note: [{ ...person, text: 'Cello' }],
	add_gift: [{ ...person, title: 'Book', given: false }],
	add_todo: [{ ...person, text: 'Call' }],
	add_date: [{ ...person, text: 'Name day', day: '--06-12', dateKind: 'custom' }],
	add_plan: [{ ...person, text: 'Zoo' }],
	set_birthday: [
		{ ...person, day: '2019-03-04' },
		{ ...person, age: 7 }
	],
	set_school: [{ ...person, text: '2. Klasse' }],
	mark_gift_given: [{ ...person, giftId: 'g1' }],
	mark_gift_bought: [{ ...person, giftId: 'g1' }],
	tick_todo: [{ ...person, todoId: 't1' }]
};
/** Written by a client on its own, never in a set (docs/dev/02 §2.28.5). */
const NOT_IN_A_SET: CommandType[] = [
	'moment.capture',
	'gift.markGiven',
	'gift.markBought',
	'todo.tick'
];

describe('the tables', () => {
	it('every command the assistant can write has an inverse and an expectation', async () => {
		const frame = { id: 'c', issuedAt: 0, today: '2026-12-23' };
		const commands = WRITE_TOOLS.flatMap(({ name }) => {
			const calls = CALLS[name];
			if (!calls) throw new Error(`${name} has no example arguments here`);
			return calls.map((args) => {
				const made = writeCommandOf({ name, arguments: args }, frame);
				if (!made || 'error' in made) throw new Error(`${name} made no command`);
				return made.command;
			});
		});
		// One or more per proposal kind, and the four a client writes on its own.
		expect(commands.length).toBeGreaterThanOrEqual(ITEM_KINDS.length + NOT_IN_A_SET.length);
		for (const command of commands) {
			const expected = await currentValue(
				world.deps.reads,
				{ id: 'u1', householdId: 'h1' },
				command
			);
			const known = !NOT_IN_A_SET.includes(command.type);
			expect([command.type, isInvertible(command), expected !== null]).toEqual([
				command.type,
				known,
				known
			]);
		}
	});
});
