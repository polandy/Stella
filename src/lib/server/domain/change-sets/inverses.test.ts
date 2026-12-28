import { beforeEach, describe, expect, it } from 'bun:test';
import { sql } from 'drizzle-orm';
import type { Command } from '../../../commands/commands';
import { ITEM_KINDS, commandOf } from '../../../assistant/proposals';
import { inEnglish } from '../../../i18n/phrase';
import { ContactGoneError } from '../contacts/require-visible';
import { storedBirth } from '../contacts/stored-birth';
import * as schema from '../../db/schema';
import { createServices } from '../../services/app-services';
import { changeSetCommands as add, changeSetDb, commandWith } from '../testing/change-set-db';
import { applyChangeSet, undoChangeSet, type ChangeSetItem, type UndoOutcome } from './change-sets';
import { editContactField } from '../contact-fields/contact-fields';
import { setDateReminding } from '../dates/important-dates';
import { currentValue } from './expectations';
import { isInvertible } from './inverses';

const actor = { userId: 'u1', householdId: 'h1', locale: 'en' as const };
const { note, noteMention, gift, giftCoGiver, todo, importantDate, activityIdea } = schema;
const { contactField, contact, activityLog, home, homeMember } = schema;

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
	field: () => world.db.select().from(contactField).orderBy(contactField.id).all(),
	contact: () => world.db.select().from(contact).all()
};
const everything = () => Object.values(all).map((read) => read());

const YESTERDAY = Date.UTC(2026, 11, 22);
const oldTimes = { createdAt: YESTERDAY, updatedAt: YESTERDAY + 1 };
const setBirthdayColumns = (birth: Partial<typeof contact.$inferInsert>) =>
	world.db
		.update(contact)
		.set({
			birthDate: null,
			birthDatePrecision: 'full',
			birthYearEstimate: null,
			...birth,
			...oldTimes
		})
		.run();
const setBorn = (birthDate: string, birthDatePrecision: 'year' | 'age') =>
	world.db
		.update(contact)
		.set({ ...storedBirth({ birthDate, birthDatePrecision }), ...oldTimes })
		.run();

describe('what takes a set back', () => {
	it.each([
		['note', add.note()],
		['gift', add.gift()],
		['gift', add.gift('Book', '2026-12-24')],
		['todo', add.todo()],
		['date', add.date()],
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
		expect(all.contact()).toMatchObject([{ birthDate: null, birthYearEstimate: '2019' }]);
		expect(await undo()).toEqual(undone);
		expect(all.contact()).toMatchObject([
			{ birthDate: null, birthDatePrecision: 'full', birthYearEstimate: null }
		]);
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

	it('a main giver renamed since does not keep the gift', async () => {
		const tom = { id: 'tom', householdId: 'h1', createdBy: 'u1', displayName: 'Tom' };
		world.db.insert(contact).values(tom).run();
		const { payload } = add.gift('Book', '2026-12-24');
		await apply(fresh(commandWith('gift.add', { ...payload, giver: { contactId: 'tom' } })));
		expect(all.gift()).toMatchObject([{ giverContactId: 'tom' }]);
		world.db.update(contact).set({ displayName: 'Thomas' }).run();
		expect(await undo()).toEqual(undone);
		expect(all.gift()).toEqual([]);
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
			expect([row?.birthDate, row?.birthYearEstimate]).toEqual(
				precision === 'age' ? [null, '2018'] : ['2018', null]
			);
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

	// Set, change, mute and remove, each taken back to the very columns and time it found (ADR-152).
	const day = { birthDate: '--03-04', birthDatePrecision: 'month_day' } as const;
	it.each([
		['set over nothing', {}, add.setBirthday('2019-03-04'), null],
		['set beside an estimate', { birthYearEstimate: '2018' }, add.setBirthday('--03-04'), null],
		[
			'set over an estimate, which it clears',
			{ birthYearEstimate: '2018' },
			add.setBirthday('2019-03-04'),
			'2018'
		],
		[
			'changed',
			{ birthDate: '2019-03-04', birthDatePrecision: 'full' },
			add.setBirthday('2019-03-05'),
			'2019-03-04'
		],
		['muted', { ...day, birthYearEstimate: '2018' }, add.setBirthday(undefined, true), '--03-04'],
		['shown again', { ...day, birthdayMuted: 1 }, add.setBirthday(undefined, false), '--03-04'],
		[
			'removed with its estimate and switch',
			{ ...day, birthYearEstimate: '2018', birthdayMuted: 1 },
			add.setBirthday(null),
			'--03-04'
		]
	] as const)(
		'contact.setBirthday %s: undo puts the profile back as it was',
		async (_, birth, command, expected) => {
			setBirthdayColumns(birth);
			const before = everything();
			await apply({ command, expect: expected });
			expect(all.contact()).not.toEqual(before[6]);
			expect(await undo()).toEqual(undone);
			expect(everything()).toEqual(before);
		}
	);

	it('a birthday a device kept offline as date.add lands once in the profile, and comes undone', async () => {
		setBirthdayColumns({ birthYearEstimate: '2018' });
		const before = everything();
		await apply({ command: add.birthday('2019-03-05'), expect: '2018' });
		expect(all.date()).toEqual([]);
		expect(all.contact()).toMatchObject([
			{
				birthDate: '2019-03-05',
				birthDatePrecision: 'full',
				birthYearEstimate: null,
				birthdayMuted: 0
			}
		]);
		expect(await undo()).toEqual(undone);
		expect(everything()).toEqual(before);
	});

	it('a muted birthday sent as date.add lands muted in the profile', async () => {
		const muted = commandWith('date.add', { ...add.birthday('--03-04').payload, remind: false });
		await apply(fresh(muted));
		expect(all.date()).toEqual([]);
		expect(all.contact()).toMatchObject([
			{ birthDate: '--03-04', birthDatePrecision: 'month_day', birthdayMuted: 1 }
		]);
	});

	it('an undo step kept from before ADR-152 that would bring back a birthday row is kept as it is', async () => {
		await apply(fresh(add.note()));
		const [stored] = world.db.select().from(schema.changeSet).all();
		const birthday = {
			id: 'old-birthday',
			contactId: 'lea',
			label: null,
			...oldTimes,
			kind: 'birthday',
			date: '2019-03-04',
			recursYearly: true,
			remind: true
		};
		const inverse = stored?.inverse.replace('"dates":[]', `"dates":[${JSON.stringify(birthday)}]`);
		expect(inverse).toContain('"kind":"birthday"');
		world.db
			.update(schema.changeSet)
			.set({ inverse: inverse ?? '' })
			.run();
		expect(await undo()).toMatchObject({ status: 'undone', kept: [{ type: 'note.add' }] });
		expect([all.note().length, all.date()]).toEqual([1, []]);
	});

	it('a yearless birthday and a birth year are both written, and both undone', async () => {
		const before = everything();
		await apply(fresh(add.setBirthday('--03-04')), fresh(add.birthYear('2019')));
		expect(all.contact()).toMatchObject([{ birthDate: '--03-04', birthYearEstimate: '2019' }]);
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
		const now = { displayName: 'Lea M.', birthYearEstimate: '2018', updatedAt: world.clock.now() };
		expect(all.contact()).toMatchObject([now]);
	});
});

describe('what was changed since', () => {
	const other = { ...actor, userId: 'u2' };
	const onLea = { contactId: 'lea', visibility: 'shared' as const };
	const idIn = (kind: 'gift' | 'date' | 'plan' | 'field' | 'note') => {
		const [row] = all[kind]();
		if (!row) throw new Error(`the set wrote no ${kind}`);
		return row.id;
	};

	/** Undoes the set, whose one record has to stay exactly as it stands. */
	async function expectKept(kind: keyof typeof all, command: Command, title: string) {
		const edited = everything();
		expect(all[kind]()).toHaveLength(1);
		const kept = [{ index: 0, type: command.type, contactId: 'lea', title }];
		expect(await undo()).toEqual({ status: 'undone', kept });
		expect(everything()).toEqual(edited);
	}

	// The clock stands still between set and edit, so the time alone does not tell them apart.
	it('a gift another member edits is kept', async () => {
		await apply(fresh(add.gift()));
		const edit = { ...onLea, giftId: idIn('gift'), title: 'Raclette set', note: null, url: null };
		await world.deps.handlers['gift.edit'](other, { ...edit, givenOn: null, occasion: null });
		expect(all.gift()).toMatchObject([{ title: 'Raclette set' }]);
		await expectKept('gift', add.gift(), 'Fondue set');
	});

	it('an outing another member edits is kept', async () => {
		await apply(fresh(add.plan()));
		const edit = { ...onLea, planId: idIn('plan'), title: 'Go to the lake', note: null, url: null };
		await world.deps.handlers['plan.edit'](other, edit);
		expect(all.plan()).toMatchObject([{ title: 'Go to the lake' }]);
		await expectKept('plan', add.plan(), 'Go to the zoo');
	});

	it('an outing another member ticks is kept', async () => {
		await apply(fresh(add.plan()));
		await world.deps.handlers['plan.done'](other, { contactId: 'lea', planId: idIn('plan') });
		expect(all.plan()).toMatchObject([{ doneBy: 'u2' }]);
		await expectKept('plan', add.plan(), 'Go to the zoo');
	});

	it('a date another member mutes is kept', async () => {
		await apply(fresh(add.date()));
		const { stores, clock } = world.deps;
		const muted = { contactId: 'lea', dateId: idIn('date'), remind: false };
		await setDateReminding({ ...stores, clock }, { id: 'u2', householdId: 'h1' }, muted);
		expect(all.date()).toMatchObject([{ remind: 0 }]);
		await expectKept('date', add.date(), 'Name day');
	});

	it('a school another member edits is kept', async () => {
		await apply(fresh(add.school()));
		const edit = { contactId: 'lea', fieldId: idIn('field'), label: null, value: '3. Klasse' };
		const member = { id: 'u2', householdId: 'h1' };
		await editContactField({ ...world.deps.stores, clock: world.clock }, member, edit);
		expect(all.field()).toMatchObject([{ value: '3. Klasse' }]);
		await expectKept('field', add.school(), '2. Klasse (2026/27)');
	});

	// Only its author may edit a note, so here the edit is their own.
	it('a note its author edits is kept', async () => {
		await apply(fresh(add.note()));
		const edit = { id: idIn('note'), title: null, body: 'Plays the harp' };
		const written = { ...edit, visibility: 'shared' as const, updatedAt: world.clock.now() };
		const author = { id: 'u1', householdId: 'h1' };
		expect(await world.deps.stores.notes.updateOwn(author, written)).toBe(true);
		await expectKept('note', add.note(), 'Plays the cello');
	});

	it('a gift that got another giver is kept', async () => {
		await apply(fresh(add.gift()));
		const second = { giftId: idIn('gift'), position: 1, contactId: 'lea' };
		world.db.insert(giftCoGiver).values(second).run();
		await expectKept('gift', add.gift(), 'Fondue set');
		expect(world.db.select().from(giftCoGiver).all()).toHaveLength(1);
	});

	/** Each column an edit can change on its own, by its name in the database. */
	const COLUMNS = [
		{
			kind: 'note' as const,
			command: add.note(),
			title: 'Plays the cello',
			table: note,
			values: { title: 'Music', body: 'Harp', is_pinned: 1, visibility: 'private', updated_at: 1 }
		},
		{
			kind: 'gift' as const,
			command: add.gift(),
			title: 'Fondue set',
			table: gift,
			values: {
				title: 'Raclette set',
				note: 'Red',
				url: 'https://a.test',
				state: 'bought',
				given_on: '2026-12-24',
				occasion: 'christmas',
				when_checked_on: '2026-12-23',
				giver_contact_id: 'lea',
				giver_is_household: 1,
				giver_left_name: 'Tom',
				stored_at: 'Attic',
				value: 20,
				hidden_from_recipient: 1,
				visibility: 'private',
				updated_at: 1
			}
		},
		{
			kind: 'plan' as const,
			command: add.plan(),
			title: 'Go to the zoo',
			table: activityIdea,
			values: {
				title: 'Go to the lake',
				note: 'By train',
				url: 'https://a.test',
				booked_at: 1,
				booked_by: 'u2',
				hidden_from_person: 1,
				visibility: 'private',
				updated_at: 1
			}
		},
		{
			kind: 'date' as const,
			command: add.date(),
			title: 'Name day',
			table: importantDate,
			values: {
				kind: 'anniversary',
				label: 'Party',
				date: '--06-13',
				recurs_yearly: 0,
				remind: 0,
				updated_at: 1
			}
		},
		{
			kind: 'field' as const,
			command: add.school(),
			title: '2. Klasse (2026/27)',
			table: contactField,
			values: { label: 'Primar', value: '3. Klasse', meta: 'm', sort_order: 1, updated_at: 1 }
		}
	].flatMap(({ values, ...rest }) =>
		Object.entries(values).map(([column, value]) => ({ ...rest, column, value }))
	);

	it.each(COLUMNS)(
		'a $kind whose $column alone changed is kept',
		async ({ kind, command, title, table, column, value }) => {
			await apply(fresh(command));
			const written = everything();
			world.db.run(sql`update ${table} set ${sql.identifier(column)} = ${value}`);
			expect(everything()).not.toEqual(written);
			await expectKept(kind, command, title);
		}
	);
});

describe('what takes a changed value back', () => {
	const onLea = { contactId: 'lea' };
	const byU2 = { ...actor, userId: 'u2' };
	const rename = (lastName: string, formerName?: string) =>
		commandWith('contact.editName', {
			...onLea,
			lastName,
			...(formerName !== undefined && { formerName }),
			keepFormerName: false
		});
	const job = (jobTitle: string) => commandWith('contact.setJob', { ...onLea, jobTitle });
	const death = (day: string | null) =>
		commandWith('contact.setDeath', { ...onLea, deceased: true, day });
	const renames = () => world.db.select().from(activityLog).all().length;
	const lea = () => {
		const [person] = all.contact();
		if (!person) throw new Error('Lea is gone');
		return person;
	};

	beforeEach(() => {
		world.db
			.update(contact)
			.set({
				displayName: 'Lea Muster',
				firstName: 'Lea',
				lastName: 'Muster',
				formerName: 'Huber',
				jobTitle: 'Nurse',
				company: 'City hospital',
				...oldTimes
			})
			.run();
		world.db
			.insert(contactField)
			.values([
				{ id: 'f1', ...onLea, kind: 'phone', label: 'Mobile', value: '079 555 00 11', ...oldTimes },
				{ id: 'f2', ...onLea, kind: 'phone', label: 'Work', value: '044 555 77 00', ...oldTimes }
			])
			.run();
	});

	const edit = (value = '044 555 12 34') =>
		commandWith('field.edit', { ...onLea, fieldId: 'f1', value });
	const remove = commandWith('field.remove', { ...onLea, fieldId: 'f1' });

	it.each([
		['a name', rename('Meier', 'Muster'), 'Muster\nHuber'],
		['a job', job('Doctor'), 'Nurse'],
		['a death', death('2026-12-18'), null],
		['a death without a day', death(null), null],
		['one of two phone numbers', edit(), '079 555 00 11'],
		['a removed phone number', remove, '079 555 00 11'],
		['an archive', commandWith('contact.archive', { contactId: 'lea' }), null]
	] as const)('undo of %s puts everything back as it was', async (_what, command, expect_) => {
		const before = everything();
		await apply({ command, expect: expect_ });
		expect(everything()).not.toEqual(before);
		expect(await undo()).toEqual(undone);
		expect(everything()).toEqual(before);
	});

	it('writes what the command says, and leaves the other number alone', async () => {
		await apply(
			{ command: rename('Meier', 'Muster'), expect: 'Muster\nHuber' },
			{ command: job('Doctor'), expect: 'Nurse' },
			{ command: death('2026-12-18'), expect: null },
			{ command: edit(), expect: '079 555 00 11' }
		);
		expect(lea()).toMatchObject({
			displayName: 'Lea Meier',
			lastName: 'Meier',
			formerName: 'Muster',
			jobTitle: 'Doctor',
			company: 'City hospital',
			isDeceased: 1,
			deathDate: '2026-12-18'
		});
		expect(all.field().map(({ label, value }) => [label, value])).toEqual([
			['Mobile', '044 555 12 34'],
			['Work', '044 555 77 00']
		]);
		expect(await undo()).toEqual(undone);
		expect(lea()).toMatchObject({ displayName: 'Lea Muster', jobTitle: 'Nurse', isDeceased: 0 });
	});

	it('a restore brings somebody back, and its undo archives them as they were', async () => {
		world.db.update(contact).set({ archivedAt: YESTERDAY }).run();
		const before = everything();
		await apply({
			command: commandWith('contact.restore', { contactId: 'lea' }),
			expect: 'archived'
		});
		expect(lea().archivedAt).toBeNull();
		expect(await undo()).toEqual(undone);
		expect(everything()).toEqual(before);
	});

	it('an archive undone after somebody restored them leaves them as they are', async () => {
		await apply({ command: commandWith('contact.archive', { contactId: 'lea' }), expect: null });
		expect(lea().archivedAt).not.toBeNull();
		world.db.update(contact).set({ archivedAt: null }).run();
		const answer = await undo();
		expect(answer).toMatchObject({ kept: [{ index: 0, type: 'contact.archive' }] });
		expect(lea().archivedAt).toBeNull();
	});

	it('two parts of one name are both written, and both undone', async () => {
		const before = everything();
		const former = { ...onLea, formerName: 'Gerber', keepFormerName: false };
		await apply(
			{ command: rename('Meier'), expect: 'Muster' },
			{ command: commandWith('contact.editName', former), expect: 'Huber' }
		);
		expect(lea()).toMatchObject({ lastName: 'Meier', formerName: 'Gerber' });
		expect(await undo()).toEqual(undone);
		expect(everything()).toEqual(before);
	});

	it('two residents each changing their own line both move, and are undone last first', async () => {
		const person = { householdId: 'h1', createdBy: 'u1' };
		world.db
			.insert(contact)
			.values({ id: 'mia', ...person, displayName: 'Mia' })
			.run();
		world.db
			.insert(home)
			.values({ id: 'home-1', ...person, value: 'Lindenweg 4', ...oldTimes })
			.run();
		world.db
			.insert(homeMember)
			.values(
				['lea', 'mia'].map((contactId) => ({
					homeId: 'home-1',
					contactId,
					createdBy: 'u1',
					createdAt: YESTERDAY
				}))
			)
			.run();
		const record = () => [
			everything(),
			world.db.select().from(home).all(),
			world.db.select().from(homeMember).orderBy(homeMember.contactId).all()
		];
		const move = (contactId: string, value: string) => ({
			command: commandWith('home.changeLine', {
				contactId,
				homeId: 'home-1',
				value,
				scope: 'only'
			}),
			expect: 'Lindenweg 4'
		});
		const before = record();
		await apply(move('lea', 'Seeweg 1'), move('mia', 'Bergweg 2'));
		// Lea moved out with a field; Mia, then alone, rewrote the home itself.
		expect(all.field().filter(({ kind }) => kind === 'address')).toMatchObject([
			{ contactId: 'lea', value: 'Seeweg 1' }
		]);
		expect(world.db.select().from(home).all()).toMatchObject([{ value: 'Bergweg 2' }]);
		expect(await undo()).toEqual(undone);
		expect(record()).toEqual(before);
	});

	it('undo of a new last name says so on Home, and gives *no last name* back', async () => {
		world.db
			.update(contact)
			.set({ lastName: null, displayName: 'Lea', withoutLastNameAt: 5 })
			.run();
		await apply({ command: rename('Meier'), expect: null });
		expect([lea().withoutLastNameAt, renames()]).toEqual([null, 1]);
		expect(await undo()).toEqual(undone);
		expect([lea().displayName, lea().withoutLastNameAt, renames()]).toEqual(['Lea', 5, 2]);
	});

	it('a change to the same value changes nothing, and undo leaves it so', async () => {
		const before = lea();
		await apply(
			{ command: rename('Muster'), expect: 'Muster' },
			{ command: job('Nurse'), expect: 'Nurse' }
		);
		const { updatedAt: _then, ...same } = before;
		expect([lea(), renames()]).toMatchObject([same, 0]);
		expect(await undo()).toEqual(undone);
		expect([lea(), renames()]).toEqual([before, 0]);
	});

	it.each([
		['a name', rename('Meier'), 'Muster', { lastName: 'Keller' }, 'Lea Meier'],
		['a job', job('Doctor'), 'Nurse', { jobTitle: 'Chef' }, 'Doctor, City hospital'],
		['a death', death(null), null, { isDeceased: 0 }, 'Lea Muster']
	] as const)('%s changed since is kept', async (_what, command, expect_, since, title) => {
		await apply({ command, expect: expect_ });
		world.db.update(contact).set(since).run();
		const edited = everything();
		const kept = [{ index: 0, type: command.type, contactId: 'lea', title }];
		expect(await undo()).toEqual({ status: 'undone', kept });
		expect(everything()).toEqual(edited);
	});

	it('another part of the person changed since does not keep the name', async () => {
		await apply({ command: rename('Meier'), expect: 'Muster' });
		world.db.update(contact).set({ jobTitle: 'Chef', updatedAt: 9 }).run();
		expect(await undo()).toEqual(undone);
		expect(lea()).toMatchObject({
			lastName: 'Muster',
			jobTitle: 'Chef',
			updatedAt: world.clock.now()
		});
	});

	it('a number changed since is kept, a removed one is not put back over a new school', async () => {
		await apply({ command: edit(), expect: '079 555 00 11' });
		const later = { contactId: 'lea', fieldId: 'f1', value: '1' };
		await world.deps.handlers['field.edit'](byU2, later);
		const kept = [{ index: 0, type: 'field.edit' as const, ...onLea, title: '044 555 12 34' }];
		expect(await undo()).toEqual({ status: 'undone', kept });
		expect(all.field()[0]?.value).toBe('1');
	});

	it('a removed school is not put back beside the one noted since', async () => {
		world.db
			.update(contactField)
			.set({ kind: 'school' })
			.where(sql`id = 'f1'`)
			.run();
		await apply({ command: remove, expect: '079 555 00 11' });
		await world.deps.handlers['field.add'](byU2, add.school('3. Klasse').payload);
		expect(await undo()).toMatchObject({ kept: [{ type: 'field.remove' }] });
		expect(all.field().filter(({ kind }) => kind === 'school')).toMatchObject([
			{ value: '3. Klasse' }
		]);
	});

	it('nothing is put back on a person out of sight since', async () => {
		await apply(
			{ command: rename('Meier'), expect: 'Muster' },
			{ command: edit(), expect: '079 555 00 11' }
		);
		world.db.update(contact).set({ visibility: 'private', createdBy: 'u2' }).run();
		const before = everything();
		expect(await undo()).toMatchObject({ kept: [{ index: 0 }, { index: 1 }] });
		expect(everything()).toEqual(before);
	});

	const commands: Command[] = [
		rename('Meier'),
		job('Doctor'),
		death(null),
		edit(),
		remove,
		commandWith('home.changeLine', { ...onLea, homeId: 'home-1', value: 'x', scope: 'only' })
	];
	it.each(commands.map((command) => ({ type: command.type, command })))(
		'$type about a person private to somebody else, or gone, refuses the whole set',
		async ({ command }) => {
			const refused = async () => {
				const outcome = await applyChangeSet(world.deps, byU2, {
					id: 'set-2',
					items: [fresh(command)]
				});
				if (outcome.status !== 'refused') return outcome.status;
				return [outcome.index, inEnglish(outcome.reason)];
			};
			world.db.update(contact).set({ visibility: 'private' }).run();
			const before = everything();
			expect(await refused()).toEqual([0, 'Contact not found']);
			const handler = world.deps.handlers[command.type] as (
				by: typeof byU2,
				payload: unknown
			) => Promise<unknown>;
			await expect(handler(byU2, command.payload)).rejects.toBeInstanceOf(ContactGoneError);
			expect(everything()).toEqual(before);
			world.db.delete(contact).run();
			expect(await refused()).toEqual([0, 'Contact not found']);
		}
	);

	describe('an address on a shared home', () => {
		const lines = () => world.db.select().from(home).all();
		const members = () => world.db.select().from(homeMember).all();
		const change = (scope: 'only' | 'everyone') =>
			commandWith('home.changeLine', { ...onLea, homeId: 'home-1', value: 'Seeweg 9', scope });
		const own = () => all.field().filter(({ kind }) => kind === 'address');

		beforeEach(() => {
			const person = { householdId: 'h1', createdBy: 'u1' };
			world.db
				.insert(contact)
				.values([
					{ id: 'tom', ...person, displayName: 'Tom' },
					// Seen by u2 alone.
					{
						id: 'eva',
						householdId: 'h1',
						createdBy: 'u2',
						visibility: 'private',
						displayName: 'Eva'
					}
				])
				.run();
			world.db
				.insert(home)
				.values({ id: 'home-1', ...person, value: 'Lindenweg 4', label: 'Home', ...oldTimes })
				.run();
			world.db
				.insert(homeMember)
				.values(
					['lea', 'tom', 'eva'].map((contactId) => ({
						homeId: 'home-1',
						contactId,
						createdBy: 'u2',
						createdAt: YESTERDAY
					}))
				)
				.run();
		});
		const homesNow = () => [
			lines(),
			members().toSorted((a, b) => a.contactId.localeCompare(b.contactId))
		];

		it.each(['only', 'everyone'] as const)('for %s, and undone', async (scope) => {
			const before = [everything(), homesNow()];
			await apply({ command: change(scope), expect: 'Lindenweg 4' });
			const who = members().map(({ contactId }) => contactId);
			expect([lines()[0]?.value, who.toSorted(), own().map((f) => [f.contactId, f.value])]).toEqual(
				scope === 'only'
					? ['Lindenweg 4', ['eva', 'tom'], [['lea', 'Seeweg 9']]]
					: ['Seeweg 9', ['lea', 'tom'], [['eva', 'Lindenweg 4']]]
			);
			expect(await undo()).toEqual(undone);
			expect([everything(), homesNow()]).toEqual(before);
		});

		it('a home gone since is kept', async () => {
			await apply({ command: change('only'), expect: 'Lindenweg 4' });
			world.db.delete(homeMember).run();
			expect(lines()).toEqual([]);
			const kept = [{ index: 0, type: 'home.changeLine' as const, ...onLea, title: 'Seeweg 9' }];
			expect(await undo()).toEqual({ status: 'undone', kept });
			expect(own().map(({ value }) => value)).toEqual(['Seeweg 9']);
		});
	});
});

describe('the tables', () => {
	it('every item a proposal files has an inverse and an expectation; a moment is no item', async () => {
		const viewer = { id: 'u1', householdId: 'h1' };
		const frame = { id: 'c', issuedAt: 0, visibility: 'shared' as const };
		const person = { status: 'known' as const, id: 'lea' };
		const base = { key: 'k', person, dated: null, giver: null, previous: null, when: null };
		const fields = { text: 'Cello', day: '--06-12', month: null, dateKind: null, given: false };
		const rest = { occasion: null, age: null, birthYear: '2019' };
		for (const kind of ITEM_KINDS) {
			const command = commandOf({ ...base, ...fields, ...rest, kind }, 'lea', frame);
			const expected = await currentValue(world.deps.reads, viewer, command);
			expect([kind, isInvertible(command), expected !== null]).toEqual([kind, true, true]);
		}
		const moment = commandWith('moment.capture', {
			...{ body: 'Zoo', entryDate: '2026-12-20', visibility: 'shared', newPeople: [] }
		});
		expect(isInvertible(moment)).toBe(false);
	});
});
