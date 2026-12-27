import { beforeEach, describe, expect, it } from 'bun:test';
import { choiceOf } from '../../../assistant/relations';
import type { Command } from '../../../commands/commands';
import { inEnglish } from '../../../i18n/phrase';
import * as schema from '../../db/schema';
import { seedRelationshipTypes } from '../../db/seed';
import { createServices } from '../../services/app-services';
import { CommandFailedError } from '../commands/dispatch';
import { changeSetCommands as add, changeSetDb, commandWith } from '../testing/change-set-db';
import {
	applyChangeSet,
	undoChangeSet,
	type ChangeSetItem,
	type SetMoment,
	type UndoOutcome
} from './change-sets';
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
		const row = { memberId: 'u1', createdAt: world.clock.now(), undoneAt: null };
		const stored = await world.deps.changeSets.find('h1', 'set-1');
		expect(stored).toMatchObject(row);
		const order = [{ type: 'note.add' }, { type: 'gift.add' }, { type: 'todo.add' }];
		expect(stored?.inverse).toMatchObject(order);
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

	const twice = 'Another row already changes this value. Save only one of them.';

	it('a value still as the preview showed it is replaced', async () => {
		const before = '1. Klasse (2025/26)';
		await world.deps.handlers['field.add'](actor, add.school(before).payload);
		expect(await send([{ command: add.school(), expect: before }])).toEqual(applied);
		const fields = world.db.select({ value: contactField.value }).from(contactField).all();
		expect(fields).toEqual([{ value: '2. Klasse (2026/27)' }]);
	});

	const lea = { contactId: 'lea' };
	const rename = (part: 'lastName' | 'formerName', name: string) =>
		commandWith('contact.editName', { ...lea, keepFormerName: false, [part]: name });
	const keepAsFormer = commandWith('contact.editName', {
		...lea,
		keepFormerName: true,
		lastName: 'Muster'
	});
	const job = (company: string) => commandWith('contact.setJob', { ...lea, company });
	const death = (day: string | null) =>
		commandWith('contact.setDeath', { ...lea, deceased: true, day });
	const fieldEdit = (fieldId: string) =>
		commandWith('field.edit', { ...lea, fieldId, value: '+41 79 000 00 00' });
	const fieldRemove = (fieldId: string) => commandWith('field.remove', { ...lea, fieldId });
	const move = (contactId: string, scope: 'only' | 'everyone', homeId = 'home-1') =>
		commandWith('home.changeLine', { contactId, homeId, value: 'Seeweg 1', scope });

	/** The same record named twice, whatever else each says. */
	const rec = {
		bought: commandWith('gift.markBought', { ...lea, giftId: 'r1', bought: true }),
		given: commandWith('gift.markGiven', {
			...lea,
			giftId: 'r1',
			givenOn: '2026-12-24',
			occasion: null
		}),
		giftRemove: commandWith('gift.remove', { ...lea, giftId: 'r1' }),
		tick: commandWith('todo.tick', { ...lea, todoId: 'r1' }),
		todoRemove: commandWith('todo.remove', { ...lea, todoId: 'r1' }),
		done: commandWith('plan.done', { ...lea, planId: 'r1' }),
		planRemove: commandWith('plan.remove', { ...lea, planId: 'r1' })
	};

	it.each([
		['two birthdays', add.birthday('2018-03-04'), add.birthday('--03-05')],
		['two birth years', add.birthYear('2018'), add.birthYear('2019')],
		['a birth year and a full birthday', add.birthYear(), add.birthday('2018-03-04')],
		['a full birthday and a birth year', add.birthday('2018-03-04'), add.birthYear()],
		['two school stages', add.school(), add.school('3. Klasse (2027/28)')],
		['the same name part', rename('lastName', 'Muster'), rename('lastName', 'Meier')],
		['the same job part', job('Acme'), job('Initech')],
		['two deaths', death(null), death('2026-01-02')],
		['a field edited and removed', fieldEdit('f1'), fieldRemove('f1')],
		['a home moved twice', move('lea', 'only'), move('lea', 'only')],
		['a home moved for one and for all', move('lea', 'only'), move('mia', 'everyone')],
		['a home moved for all and for one', move('mia', 'everyone'), move('lea', 'only')],
		['a school edited and added', fieldEdit('school-1'), add.school()],
		['a school added and edited', add.school(), fieldEdit('school-1')],
		['a school removed and added', fieldRemove('school-1'), add.school()],
		['a school added and removed', add.school(), fieldRemove('school-1')],
		['a kept former name and a typed one', keepAsFormer, rename('formerName', 'Meier')],
		['a typed former name and a kept one', rename('formerName', 'Meier'), keepAsFormer],
		['a gift bought and removed', rec.bought, rec.giftRemove],
		['a gift bought and given', rec.bought, rec.given],
		['a to-do ticked and removed', rec.tick, rec.todoRemove],
		['an outing done and removed', rec.done, rec.planRemove]
	])('%s are refused at the second row, and nothing is written', async (_, first, second) => {
		const mia = { id: 'mia', householdId: 'h1', createdBy: 'u1', displayName: 'Mia' };
		world.db.insert(schema.contact).values(mia).run();
		const school = { id: 'school-1', contactId: 'lea', kind: 'school' as const, value: 'Old' };
		world.db.insert(contactField).values(school).run();
		await expectRefused(send(fresh(add.note(), first, second)), 2, twice);
		expectNothingWritten();
	});

	it.each([
		['a yearless birthday and a birth year', add.birthday('--03-04'), add.birthYear()],
		['different name parts', rename('lastName', 'Muster'), rename('formerName', 'Meier')],
		['two fields', fieldRemove('f1'), fieldRemove('f2')],
		['two homes', move('lea', 'only'), move('lea', 'only', 'home-2')],
		['one home moved by each on their own', move('lea', 'only'), move('mia', 'only')]
	])('%s are two values, so the record decides', async (_, first, second) => {
		const mia = { id: 'mia', householdId: 'h1', createdBy: 'u1', displayName: 'Mia' };
		world.db.insert(schema.contact).values(mia).run();
		const items = [first, second].map((command) => ({ command, expect: 'on no record' }));
		expect((await send(items)).status).toBe('stale');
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

	it('a set about a person made private since is refused as a whole, not called changed', async () => {
		const died = { contactId: 'lea', deceased: true, day: null };
		const death = commandWith('contact.setDeath', died);
		const isDead = () => world.db.select().from(schema.contact).get()?.isDeceased;
		const hidden = { createdBy: 'u2', visibility: 'private' as const };
		world.db.update(schema.contact).set(hidden).run();
		await expectRefused(send(fresh(death, add.note())), 0, 'Contact not found');
		expectNothingWritten();
		expect(isDead()).toBe(0);
		world.db.update(schema.contact).set({ visibility: 'shared' }).run();
		expect(await send(fresh(death, add.note()))).toEqual(applied);
		expect(isDead()).toBe(1);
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
		const remove = commandWith('plan.again', { contactId: 'lea', planId: 'p1' });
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

describe('undoChangeSet', () => {
	const undo = (as = actor, id = 'set-1') => undoChangeSet(world.deps, as, { id });
	const other = { ...actor, userId: 'u2' };
	const undone: UndoOutcome = { status: 'undone', kept: [] };

	/** The answer as the member reads it. */
	async function expectTooLate(run: ReturnType<typeof undo>) {
		const outcome = await run;
		if (outcome.status !== 'refused') throw new Error(`expected a refusal, got ${outcome.status}`);
		expect(inEnglish(outcome.reason)).toBe('This can no longer be undone');
	}

	it('takes every item back and notes when', async () => {
		await send(fresh(add.note(), add.gift(), add.todo(), add.date()));
		world.clock.advance(5);
		expect(await undo()).toEqual(undone);
		expect(rows()).toEqual([0, 0, 0, 0]);
		const stored = await world.deps.changeSets.find('h1', 'set-1');
		expect(stored?.undoneAt).toBe(world.clock.now());
	});

	it("undo after another member's edit leaves that record and names it in kept", async () => {
		await send(fresh(add.note(), add.todo(), add.gift()));
		const [{ id: todoId } = { id: '' }] = world.db.select().from(todo).all();
		const edit = { contactId: 'lea', todoId, title: 'Send both', dueOn: null };
		await world.deps.handlers['todo.edit'](other, { ...edit, visibility: 'shared' });
		const kept = [
			{ index: 1, type: 'todo.add' as const, contactId: 'lea', title: 'Send the recipe' }
		];
		expect(await undo()).toEqual({ status: 'undone', kept });
		expect(rows()).toEqual([0, 0, 1, 0]);
		expect(world.db.select().from(todo).all()).toMatchObject([{ id: todoId, title: 'Send both' }]);
		await expectTooLate(undo());
	});

	it('a value changed or removed since is kept as it is, the one before not put back', async () => {
		const before = '1. Klasse (2025/26)';
		await world.deps.handlers['field.add'](actor, add.school(before).payload);
		await world.deps.handlers['contact.birthEstimate'](actor, add.birthYear('2018').payload);
		await send([
			{ command: add.school(), expect: before },
			{ command: add.birthYear('2019'), expect: '2018' }
		]);
		world.db.delete(contactField).run();
		await world.deps.handlers['contact.birthEstimate'](other, add.birthYear('2020').payload);
		expect(await undo()).toMatchObject({
			status: 'undone',
			kept: [
				{ index: 0, type: 'field.add', title: '2. Klasse (2026/27)' },
				{ index: 1, type: 'contact.birthEstimate', title: '2019' }
			]
		});
		expect(world.db.select().from(contactField).all()).toEqual([]);
		expect(world.db.select().from(schema.contact).all()).toMatchObject([
			{ birthYearEstimate: '2020' }
		]);
	});

	it('a birthday whose person got a birth year since is kept', async () => {
		await world.deps.handlers['contact.birthEstimate'](actor, add.birthYear('2018').payload);
		await send([{ command: add.birthday('2018-03-04'), expect: '2018' }]);
		await world.deps.handlers['contact.birthEstimate'](other, add.birthYear('2019').payload);
		expect(await undo()).toMatchObject({ kept: [{ type: 'date.add', title: '2018-03-04' }] });
		expect(rows()).toEqual([0, 0, 0, 1]);
		expect(world.db.select().from(schema.contact).all()).toMatchObject([
			{ birthYearEstimate: '2019' }
		]);
	});

	it('undo by another member is refused', async () => {
		await send(fresh(add.note()));
		await expectTooLate(undo(other));
		expect(rows()).toEqual([1, 0, 0, 0]);
		expect(await undo()).toEqual(undone);
	});

	it('undo twice is refused the second time', async () => {
		await send(fresh(add.note()));
		expect(await undo()).toEqual(undone);
		await expectTooLate(undo());
	});

	it('a set older than 24 hours is refused with its message', async () => {
		await send(fresh(add.note()));
		world.clock.advance(CHANGE_SET_RETENTION_MS + 1);
		await expectTooLate(undo());
		expect(rows()).toEqual([1, 0, 0, 0]);
	});

	it('a set exactly 24 hours old is still taken back, an unknown one is refused', async () => {
		await send(fresh(add.note()));
		world.clock.advance(CHANGE_SET_RETENTION_MS);
		await expectTooLate(undo(actor, 'nope'));
		expect(await undo()).toEqual(undone);
	});

	it('a failing removal takes nothing back, and the set can be undone later', async () => {
		await send(fresh(add.gift(), add.note()));
		const remove = world.deps.handlers['gift.remove'];
		world.deps.handlers['gift.remove'] = () => Promise.reject(new Error('disk full'));
		await expect(undo()).rejects.toThrow('disk full');
		expect(rows()).toEqual([1, 1, 0, 0]);
		world.deps.handlers['gift.remove'] = remove;
		expect(await undo()).toEqual(undone);
		expect(rows()).toEqual([0, 0, 0, 0]);
	});
});

describe('a new person in a set', () => {
	const key = 'new:yara stein';
	const adding = (visibility: 'shared' | 'private' = 'shared'): ChangeSetItem => ({
		command: commandWith('contact.add', {
			...{ firstName: 'Yara', lastName: 'Stein', nickname: null, description: null },
			...{ howWeMet: null, metPlace: null, birthDate: null, birthYearEstimate: null },
			...{ gender: null, visibility, isSelf: false }
		}),
		expect: null,
		as: key
	});
	const onNew = (command: Command): ChangeSetItem => ({
		command: { ...command, payload: { ...command.payload, contactId: key } } as Command,
		expect: null
	});
	const undo = () => undoChangeSet(world.deps, actor, { id: 'set-1' });
	const people = () => world.db.select().from(schema.contact).all();
	const added = () => people().filter((one) => one.id !== 'lea');
	const contactIds = () => [
		...world.db.select().from(todo).all(),
		...world.db.select().from(gift).all()
	];

	it('is added once, and the items naming new:<key> land on the id it got', async () => {
		const outcome = await send([adding(), onNew(add.gift()), onNew(add.todo())]);
		const [yara] = added();
		expect(yara).toMatchObject({ displayName: 'Yara Stein', visibility: 'shared' });
		expect(outcome).toEqual({ ...applied, added: { [key]: yara?.id ?? '' } });
		expect(added()).toHaveLength(1);
		expect(contactIds().map((row) => row.contactId)).toEqual([yara?.id ?? '', yara?.id ?? '']);
		// Sent again, it answers with the same id and adds nobody.
		expect(await send([adding()])).toEqual(outcome);
		expect(added()).toHaveLength(1);
	});

	it('is private when the composer is', async () => {
		await send([adding('private'), onNew(add.note())]);
		expect(added()).toMatchObject([{ visibility: 'private', createdBy: 'u1' }]);
	});

	it('is the other end of a link and the giver of a gift', async () => {
		seedRelationshipTypes(world.db);
		const link = commandWith('relationship.add', {
			...{ contactId: 'lea', targetId: key, typeChoice: choiceOf('sibling'), status: null },
			...{ description: null, sinceDate: null, untilDate: null, parentKind: null }
		});
		const given = add.gift('Kite', '2026-12-01');
		const fromNew = { ...given.payload, giver: { contactId: key } };
		const outcome = await send([
			adding(),
			{ command: link, expect: null },
			{ command: { ...given, payload: fromNew }, expect: null }
		]);
		const [yara] = added();
		expect(outcome.status).toBe('applied');
		expect(world.db.select().from(schema.relationship).all()).toMatchObject([
			{ fromContactId: expect.any(String), toContactId: expect.any(String) }
		]);
		const [tie] = world.db.select().from(schema.relationship).all();
		expect([tie?.fromContactId, tie?.toContactId].sort()).toEqual(['lea', yara?.id ?? ''].sort());
		expect(world.db.select().from(gift).all()).toMatchObject([{ giverContactId: yara?.id }]);
		expect(await undo()).toEqual({ status: 'undone', kept: [] });
		expect(added()).toEqual([]);
	});

	it('refuses a key no earlier item adds, and writes nothing', async () => {
		await expectRefused(send([onNew(add.note()), adding()]), 0, unread);
		await expectRefused(send([adding(), { ...adding(), as: key }]), 1, unread);
		expectNothingWritten();
		expect(added()).toEqual([]);
	});

	it('is stale once somebody of that name was added meanwhile, and applied when expected', async () => {
		const other = { id: 'other', householdId: 'h1', createdBy: 'u2', displayName: 'Yara Stein' };
		const parts = { firstName: 'Yara', lastName: 'Stein' };
		world.db
			.insert(schema.contact)
			.values({ ...other, ...parts })
			.run();
		const items = [adding(), onNew(add.note())];
		expect(await send(items)).toEqual({
			status: 'stale',
			items: [{ index: 0, current: 'other' }]
		});
		expect(rows()).toEqual([0, 0, 0, 0]);
		const insisted = [{ ...adding(), expect: 'other' }, onNew(add.note())];
		expect(await send(insisted)).toMatchObject({ status: 'applied' });
		expect(added()).toHaveLength(2);
	});

	it('undo takes the person back with everything the set wrote on them', async () => {
		const items = [add.gift(), add.todo(), add.note(), add.date()].map(onNew);
		const job = commandWith('contact.setJob', { contactId: key, jobTitle: 'Vet' });
		await send([adding(), ...items, { command: job, expect: null }]);
		world.clock.advance(5);
		expect(await undo()).toEqual({ status: 'undone', kept: [] });
		expect(added()).toEqual([]);
		expect(rows()).toEqual([0, 0, 0, 0]);
	});

	it('undo keeps the person something was added to since, and names them', async () => {
		await send([adding(), onNew(add.gift())]);
		const [{ id } = { id: '' }] = added();
		await world.deps.handlers['todo.add'](actor, { ...add.todo().payload, contactId: id });
		const kept = { index: 0, type: 'contact.add' as const, contactId: id, title: 'Yara Stein' };
		expect(await undo()).toEqual({ status: 'undone', kept: [kept] });
		expect(added()).toHaveLength(1);
		expect(world.db.select().from(gift).all()).toEqual([]);
	});

	it('undo keeps a person changed since, and one a member said is them', async () => {
		await send([adding()]);
		const [{ id } = { id: '' }] = added();
		await world.deps.handlers['contact.setJob'](actor, { contactId: id, jobTitle: 'Vet' });
		expect(await undo()).toMatchObject({ kept: [{ type: 'contact.add' }] });
		await send([{ ...adding(), expect: id }], 'set-2');
		const second = added().find((one) => one.id !== id)?.id ?? '';
		world.db.update(schema.user).set({ selfContactId: second }).run();
		const again = await undoChangeSet(world.deps, actor, { id: 'set-2' });
		expect(again).toMatchObject({ kept: [{ contactId: second }] });
		expect(added()).toHaveLength(2);
	});
});

describe('a moment in a set', () => {
	const moment = (body = 'Zoo with Lea', more: Partial<SetMoment> = {}): SetMoment => ({
		body,
		entryDate: '2026-12-20',
		visibility: 'shared',
		newPeople: [],
		anchorId: 'lea',
		...more
	});
	const sendWith = (items: ChangeSetItem[], one: SetMoment) =>
		applyChangeSet(world.deps, actor, { id: 'set-1', items, moment: one });
	const entries = () => world.db.select().from(schema.journalEntry).all();
	const undo = () => undoChangeSet(world.deps, actor, { id: 'set-1' });

	it('is written with the items and taken back with them', async () => {
		expect(await sendWith(fresh(add.note()), moment())).toEqual(applied);
		expect(entries().map((entry) => [entry.contactId, entry.body])).toEqual([
			['lea', 'Zoo with Lea']
		]);
		expect(rows()).toEqual([1, 0, 0, 0]);
		expect(await undo()).toEqual({ status: 'undone', kept: [] });
		expect([entries(), rows()]).toEqual([[], [0, 0, 0, 0]]);
	});

	it('stands alone in a set, which an empty set without it may not', async () => {
		expect(await sendWith([], moment())).toEqual(applied);
		expect(entries()).toHaveLength(1);
		await expectRefused(send([], 'set-2'), 0, unread);
	});

	it('refused, it leaves nothing of the items', async () => {
		const run = sendWith(fresh(add.note()), moment('Zoo', { entryDate: '2026-02-30' }));
		const outcome = await run;
		expect(outcome).toMatchObject({ status: 'refused', index: 1 });
		expect([entries(), rows(), setIds()]).toEqual([[], [0, 0, 0, 0], []]);
	});

	it('is about a person the set adds, by the id they got', async () => {
		const key = 'new:yara';
		const adding: ChangeSetItem = {
			command: commandWith('contact.add', {
				...{ firstName: 'Yara', lastName: 'Stein', nickname: null, description: null },
				...{ howWeMet: null, metPlace: null, birthDate: null, birthYearEstimate: null },
				...{ gender: null, visibility: 'shared', isSelf: false }
			}),
			expect: null,
			as: key
		};
		const outcome = await sendWith([adding], moment('Zoo', { subjectIds: [key] }));
		if (outcome.status !== 'applied') throw new Error(outcome.status);
		const yara = outcome.added?.[key] ?? 'none';
		const [entry] = entries();
		const about = world.db.select().from(schema.journalSubject).all();
		expect([entry?.contactId, about.map((one) => one.contactId)]).toEqual(['lea', [yara]]);
	});

	it('edited since, it stays on undo and is named in kept', async () => {
		await sendWith(fresh(add.note()), moment());
		const [entry] = entries();
		world.db.update(schema.journalEntry).set({ body: 'Zoo with Lea and Tom' }).run();
		expect(await undo()).toEqual({
			status: 'undone',
			kept: [{ index: 1, type: 'moment.capture', contactId: 'lea', title: '' }]
		});
		if (!entry) throw new Error('no moment was written');
		expect(entries().map((one) => one.id)).toEqual([entry.id]);
		expect(rows()).toEqual([0, 0, 0, 0]);
	});

	it('deleted since, undo names nothing kept for it', async () => {
		await sendWith(fresh(add.note()), moment());
		world.db.delete(schema.journalEntry).run();
		expect(await undo()).toEqual({ status: 'undone', kept: [] });
		expect(rows()).toEqual([0, 0, 0, 0]);
	});

	it('the same id twice writes the moment once', async () => {
		await sendWith([], moment());
		expect(await sendWith([], moment())).toEqual(applied);
		expect(entries()).toHaveLength(1);
	});
});

describe('a new circle in a set (§2.28.16)', () => {
	const ref = 'new-circle:wandergruppe';
	const making = (as: string | undefined = ref): ChangeSetItem => ({
		command: commandWith('circle.create', { name: 'Wandergruppe' }),
		expect: null,
		...(as !== undefined && { as })
	});
	const joining = (circleId = ref): ChangeSetItem => ({
		command: commandWith('circle.join', {
			...{ contactId: 'lea', circleName: 'Wandergruppe', role: null, circleId }
		}),
		expect: null
	});
	const circles = () => world.db.select().from(schema.circle).all();
	const members = () => world.db.select().from(schema.circleMembership).all();
	const undo = () => undoChangeSet(world.deps, actor, { id: 'set-1' });

	it('is made once, and the join lands on the id it got, and undo takes both away', async () => {
		const outcome = await send([making(), joining()]);
		const [circle] = circles();
		expect(circles()).toHaveLength(1);
		expect(outcome).toEqual({ ...applied, added: { [ref]: circle?.id ?? '' } });
		expect(members().map(({ circleId, contactId }) => [circleId, contactId])).toEqual([
			[circle?.id ?? '', 'lea']
		]);
		expect(await undo()).toEqual({ status: 'undone', kept: [] });
		expect([circles(), members()]).toEqual([[], []]);
	});

	it('refuses a join that names a circle no item of the set makes, writing nothing', async () => {
		await expectRefused(send([joining(), making()]), 0, unread);
		expect([circles(), members()]).toEqual([[], []]);
		await expectRefused(send([joining()], 'set-2'), 0, unread);
	});

	it('refuses a name that is no circle’s, or a name on anything but a circle', async () => {
		await expectRefused(send([making('new:wandergruppe')]), 0, unread);
		await expectRefused(send([{ ...joining(), as: ref }], 'set-2'), 0, unread);
		await expectRefused(send([making(), making()], 'set-3'), 1, unread);
		expect(circles()).toEqual([]);
	});
});
