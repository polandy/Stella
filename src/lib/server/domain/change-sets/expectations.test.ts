import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import type { Command, CommandPayloads, CommandType } from '../../../commands/commands';
import * as schema from '../../db/schema';
import { createServices } from '../../services/app-services';
import { changeSetCommands as add, changeSetDb, commandWith } from '../testing/change-set-db';
import { currentValue } from './expectations';

const actor = { userId: 'u1', householdId: 'h1', locale: 'en' as const };

let world: ReturnType<typeof changeSetDb>;
beforeEach(() => {
	world = changeSetDb(createServices);
});

const read = async (command: Command) =>
	(await currentValue(world.deps.reads, { id: 'u1', householdId: 'h1' }, command))?.current;
/** Stored through the real handler, so the read meets what is really on record. */
const store = <T extends CommandType>(
	command: { type: T; payload: CommandPayloads[T] },
	by = actor
) => world.deps.handlers[command.type](by, command.payload);
const { note, gift, todo, date, birthday, plan, birthYear, school } = add;

const MENTION = 'With @{contact:lea}';
/** The command, the value it then reads, another command and what that one reads. */
const CASES: [string, Command, string, Command, string | null][] = [
	['note.add', note('Plays the cello'), 'Plays the cello', note('Plays the piano'), null],
	['note.add, other case', note('Cello'), 'Cello', note(' cello '), 'Cello'],
	['note.add, typed mention', note('With @Lea'), MENTION, note(MENTION), MENTION],
	['gift.add of an idea', gift('Fondue set'), 'Fondue set', gift('Raclette set'), null],
	['gift.add given', gift('Book', '2026-12-24'), 'Book', gift('Book', '2025-12-24'), null],
	['gift.add of the idea now given', gift('Book'), 'Book', gift('Book', '2026-12-24'), null],
	['todo.add', todo('Send the recipe'), 'Send the recipe', todo('Call Lea'), null],
	['plan.add', plan('Go to the zoo'), 'Go to the zoo', plan('Go skiing'), null],
	['date.add', date('--06-12'), '--06-12', date('--07-01'), '--06-12'],
	['date.add, other label', date('--06-12'), '--06-12', date('--06-12', 'Start'), null],
	['birthday', birthday('2019-03-04'), '2019-03-04', birthday('--05-06'), '2019-03-04'],
	['contact.birthEstimate', birthYear('2019'), '2019', birthYear('2018'), '2019'],
	['field.add', school('2. Klasse'), '2. Klasse', school('3. Klasse'), '2. Klasse']
];

describe('currentValue', () => {
	it.each(CASES)('%s: nothing, the same, another', async (_name, command, value, other, there) => {
		expect(await read(command)).toBeNull();
		await store(command);
		expect(await read(command)).toBe(value);
		expect(await read(other)).toBe(there);
	});

	it('leaves out a to-do ticked and an outing done', async () => {
		const { todoId } = await store(todo('Call Lea'));
		const { planId } = await store(plan('Go skiing'));
		await store(commandWith('todo.tick', { contactId: 'lea', todoId }));
		await store(commandWith('plan.done', { contactId: 'lea', planId }));
		expect([await read(todo('Call Lea')), await read(plan('Go skiing'))]).toEqual([null, null]);
	});

	it('an estimated birth year is replaced by a full day only, and hidden by any birthday', async () => {
		await store(birthYear('2019'));
		expect(await read(birthday('2019-03-04'))).toBe('2019');
		expect(await read(birthday('--03-04'))).toBeNull();
		await store(birthday('--03-04'));
		expect(await read(birthYear('2018'))).toBe('--03-04');
	});

	it('reads as the member: a private note of somebody else is not told', async () => {
		const { type, payload } = note('Plays the cello');
		const secret = { ...payload, visibility: 'private' as const };
		await store({ type, payload: secret }, { ...actor, userId: 'u2' });
		expect(await read(note('Plays the cello'))).toBeNull();
	});

	it('has none for a command no set takes', async () => {
		const planRef = { contactId: 'lea', planId: 'p1' };
		expect(await read(commandWith('plan.again', planRef))).toBeUndefined();
	});

	const onLea = { contactId: 'lea' };
	const field = (kind: 'phone' | 'address', value: string) =>
		commandWith('field.add', { ...onLea, kind, label: null, value });

	it('field.add of a number: only the same number is there already', async () => {
		await store(field('phone', '044 555 12 34'));
		expect(await read(field('phone', '+41 44 555 12 34'))).toBe('044 555 12 34');
		expect(await read(field('phone', '044 555 77 00'))).toBeNull();
	});

	it('field.add of a profile: the same handle at another service is another profile', async () => {
		const profile = (label: string | null, value: string) =>
			commandWith('field.add', { ...onLea, kind: 'social', label, value });
		await store(profile('Instagram', '@greta'));
		expect(await read(profile('Mastodon', '@greta'))).toBeNull();
		expect(await read(profile(null, '@greta'))).toBeNull();
		expect(await read(profile('instagram', 'greta'))).toBe('@greta');
	});

	it('contact.editName reads the parts it changes, a line each, and nothing of the others', async () => {
		const rename = (change: object) =>
			commandWith('contact.editName', { ...onLea, keepFormerName: false, ...change });
		expect(await read(rename({ lastName: 'Meier', formerName: 'Muster' }))).toBeNull();
		await store(rename({ firstName: 'Lea', lastName: 'Muster', nickname: 'Lele' }));
		expect(await read(rename({ lastName: 'Meier' }))).toBe('Muster');
		expect(await read(rename({ lastName: 'Meier', formerName: 'Muster' }))).toBe('Muster\n');
		expect(await read(rename({ formerName: 'Muster', firstName: 'Leah' }))).toBe('Lea\n');
	});

	it('contact.setJob reads the parts it changes', async () => {
		const job = (change: object) => commandWith('contact.setJob', { ...onLea, ...change });
		expect(await read(job({ jobTitle: 'Nurse' }))).toBeNull();
		await store(job({ jobTitle: 'Nurse', company: 'City hospital' }));
		expect(await read(job({ company: 'Post' }))).toBe('City hospital');
		expect(await read(job({ jobTitle: 'Doctor', company: null }))).toBe('Nurse\nCity hospital');
	});

	it('contact.setDeath reads the day, that it is not known, or nothing', async () => {
		const died = (day: string | null) =>
			commandWith('contact.setDeath', { ...onLea, deceased: true, day });
		expect(await read(died(null))).toBeNull();
		await store(died(null));
		expect(await read(died('2026-12-18'))).toBe('deceased');
		await store(died('2026-12-18'));
		expect(await read(died(null))).toBe('2026-12-18');
	});

	it('field.edit, field.remove and home.changeLine read the very record they name', async () => {
		const { fieldId } = await store(field('address', 'Lindenweg 4'));
		await store(field('address', 'Seeweg 9'));
		const edit = (id: string) => commandWith('field.edit', { ...onLea, fieldId: id, value: 'x' });
		expect(await read(edit(fieldId))).toBe('Lindenweg 4');
		expect(await read(edit('gone'))).toBeNull();
		expect(await read(commandWith('field.remove', { ...onLea, fieldId }))).toBe('Lindenweg 4');
		const { db } = world;
		db.insert(schema.home)
			.values({ id: 'home-1', householdId: 'h1', value: 'Bergweg 1', createdBy: 'u1' })
			.run();
		db.insert(schema.homeMember)
			.values({ ...onLea, homeId: 'home-1', createdBy: 'u1' })
			.run();
		const line = (homeId: string) =>
			commandWith('home.changeLine', { ...onLea, homeId, value: 'x', scope: 'only' });
		expect(await read(line('home-1'))).toBe('Bergweg 1');
		expect(await read(line('gone'))).toBeNull();
		expect(await read(field('address', 'bergweg 1'))).toBe('Bergweg 1');
	});
});

describe('currentValue of a change to a record', () => {
	const onLea = { contactId: 'lea' };

	it('reads an idea, bought, given and removed gift by its stage', async () => {
		const { giftId } = await store(gift('Teleskop'));
		const ref = { ...onLea, giftId };
		const bought = commandWith('gift.markBought', { ...ref, bought: true });
		const given = commandWith('gift.markGiven', { ...ref, givenOn: '2026-12-24', occasion: null });
		const remove = commandWith('gift.remove', ref);
		expect([await read(bought), await read(given), await read(remove)]).toEqual([
			'Teleskop',
			'Teleskop',
			'Teleskop'
		]);
		await store(bought);
		// Bought is no idea any more, but it may still be given or removed.
		expect([await read(bought), await read(given), await read(remove)]).toEqual([
			null,
			'Teleskop',
			'Teleskop'
		]);
		await store(given);
		expect([await read(bought), await read(given), await read(remove)]).toEqual([
			null,
			null,
			'Teleskop'
		]);
		await store(remove);
		expect(await read(remove)).toBeNull();
	});

	it('reads a to-do and an outing open, then done, then gone', async () => {
		const { todoId } = await store(todo('Call Lea'));
		const { planId } = await store(plan('Go skiing'));
		const tick = commandWith('todo.tick', { ...onLea, todoId });
		const remove = commandWith('todo.remove', { ...onLea, todoId });
		const done = commandWith('plan.done', { ...onLea, planId });
		const planRemove = commandWith('plan.remove', { ...onLea, planId });
		expect([await read(tick), await read(remove)]).toEqual(['Call Lea', 'Call Lea']);
		expect([await read(done), await read(planRemove)]).toEqual(['Go skiing', 'Go skiing']);
		await store(tick);
		await store(done);
		expect([await read(tick), await read(remove)]).toEqual([null, 'Call Lea']);
		expect([await read(done), await read(planRemove)]).toEqual([null, 'Go skiing']);
		await store(remove);
		await store(planRemove);
		expect([await read(remove), await read(planRemove)]).toEqual([null, null]);
	});

	it('reads a note and a yearly date by what they say', async () => {
		const { noteId } = await store(note('Plays the cello'));
		const { dateId } = await store(date('--06-12', 'Name day'));
		const plain = await store(
			commandWith('date.add', {
				...onLea,
				kind: 'anniversary',
				label: null,
				date: '--05-01',
				recursYearly: true,
				remind: true
			})
		);
		expect(await read(commandWith('note.remove', { ...onLea, noteId }))).toBe('Plays the cello');
		expect(await read(commandWith('date.remove', { ...onLea, dateId: dateId! }))).toBe('Name day');
		// Without a label a date is known by its kind.
		expect(await read(commandWith('date.remove', { ...onLea, dateId: plain.dateId! }))).toBe(
			'anniversary'
		);
		expect(await read(commandWith('note.remove', { ...onLea, noteId: 'gone' }))).toBeNull();
	});

	it('does not tell a private record of somebody else', async () => {
		const { type, payload } = note('Plays the cello');
		const secret = { ...payload, visibility: 'private' as const };
		const hidden = await store({ type, payload: secret }, { ...actor, userId: 'u2' });
		expect(await read(commandWith('note.remove', { ...onLea, noteId: hidden.noteId }))).toBeNull();
		const secretTodo = todo('Secret');
		const other = await store(
			{ type: secretTodo.type, payload: { ...secretTodo.payload, visibility: 'private' as const } },
			{ ...actor, userId: 'u2' }
		);
		expect(await read(commandWith('todo.remove', { ...onLea, todoId: other.todoId }))).toBeNull();
	});
});

describe('currentValue of a present for the stock', () => {
	const present = (over: Partial<CommandPayloads['stock.add']> = {}) =>
		commandWith('stock.add', {
			title: 'Kite',
			note: null,
			url: null,
			value: null,
			count: 2,
			ageFrom: null,
			ageTo: null,
			boughtOn: null,
			boughtAt: null,
			storedAt: null,
			ean: '4002051741938',
			description: null,
			visibility: 'shared',
			...over
		});

	it('is the count of the item it would raise, null for a new one', async () => {
		expect(await read(present())).toBeNull();
		await store(present());
		expect(await read(present())).toBe('2');
		expect(await read(present({ visibility: 'private' }))).toBeNull();
		expect(await read(present({ ean: null }))).toBeNull();
		// Refused by the handler, with its reason.
		expect(await read(present({ ean: '4002051741939' }))).toBeNull();
	});

	it('does not tell another member’s private item', async () => {
		await store(present({ visibility: 'private' }), { ...actor, userId: 'u2' });
		expect(await read(present())).toBeNull();
		expect(await read(present({ visibility: 'private' }))).toBeNull();
	});

	it('counts only the pieces the member is shown', async () => {
		const { stockItemId } = await store(present(), { ...actor, userId: 'u2' });
		world.db
			.update(schema.user)
			.set({ selfContactId: 'lea' })
			.where(eq(schema.user.id, 'u1'))
			.run();
		world.db
			.insert(schema.gift)
			.values({
				id: 'g9',
				contactId: 'lea',
				createdBy: 'u2',
				state: 'bought',
				title: 'Kite',
				hiddenFromRecipient: 1,
				stockItemId
			})
			.run();
		expect(await read(present())).toBe('1');
	});
});

describe('own moments and notes, description, gender and circles', () => {
	const onLea = { contactId: 'lea' };
	const times = { createdAt: 1, updatedAt: 1 };
	const own = { createdBy: 'u1', ...times };
	const moment = (title: string | null) =>
		commandWith('journal.edit', { ...onLea, entryId: 'j1', body: 'x', title });

	beforeEach(() => {
		const { db } = world;
		db.insert(schema.journalEntry)
			.values({
				id: 'j1',
				...onLea,
				...own,
				entryDate: '2026-10-01',
				subjectKey: 'lea',
				title: 'Walk',
				body: 'By the lake'
			})
			.run();
		db.insert(schema.note)
			.values({ id: 'n1', ...onLea, ...own, title: null, body: 'Likes tea' })
			.run();
		db.insert(schema.circle)
			.values({ id: 'c1', householdId: 'h1', name: 'Choir', ...own })
			.run();
		db.insert(schema.circleMembership)
			.values({ id: 'm1', circleId: 'c1', contactId: 'lea', role: 'Alto', ...own })
			.run();
		db.update(schema.contact).set({ description: 'Neighbour', gender: 'female' }).run();
	});

	const setRole = (contactId: string) =>
		commandWith('circle.setRole', { contactId, circleId: 'c1', role: null });
	const rename = (circleId: string) => commandWith('circle.rename', { circleId, name: 'X' });

	it.each<[string, Command, string | null]>([
		['the text of a moment', moment(null), 'By the lake'],
		['the text and title of a moment', moment('New'), 'By the lake\nWalk'],
		['a moment removed', commandWith('journal.remove', { ...onLea, entryId: 'j1' }), 'By the lake'],
		['a moment not there', commandWith('journal.remove', { ...onLea, entryId: 'gone' }), null],
		[
			'a note',
			commandWith('note.edit', { ...onLea, noteId: 'n1', body: 'x', title: null }),
			'Likes tea\n'
		],
		[
			'a note not there',
			commandWith('note.edit', { ...onLea, noteId: 'gone', body: 'x', title: null }),
			null
		],
		['a description', commandWith('contact.describe', { ...onLea, description: 'x' }), 'Neighbour'],
		['a gender', commandWith('contact.setGender', { ...onLea, gender: null }), 'female'],
		['a circle of that name', commandWith('circle.create', { name: ' choir ' }), 'Choir'],
		['a new circle name', commandWith('circle.create', { name: 'Judo' }), null],
		['a circle renamed', rename('c1'), 'Choir'],
		['a circle not there', rename('gone'), null],
		['a role', setRole('lea'), 'Alto'],
		['a role of somebody not in the circle', setRole('gone'), null]
	])('reads %s', async (_name, command, current) => {
		expect(await read(command)).toBe(current);
	});
});
