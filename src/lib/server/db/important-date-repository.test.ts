import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { Viewer } from '../access/visibility';
import { createTranslator } from '../../i18n/translate';
import { calendarFeed } from '../domain/dates/calendar-feed';
import type { NewImportantDate } from '../domain/dates/important-dates';
import * as schema from './schema';
import {
	createDrizzleBirthdayStore,
	createDrizzleBirthValueStore,
	createDrizzleImportantDateRepository
} from './important-date-repository';
import { testDb } from '../testing/test-db';

const H = 'household-1';
const U1 = 'user-1';
const U2 = 'user-2';
const viewerU1: Viewer = { id: U1, householdId: H };
const viewerU2: Viewer = { id: U2, householdId: H };

let db: BunSQLiteDatabase<typeof schema>;
let repo: ReturnType<typeof createDrizzleImportantDateRepository>;

function date(over: Partial<NewImportantDate>): NewImportantDate {
	return {
		id: 'd',
		contactId: 'c-shared',
		kind: 'anniversary',
		label: null,
		date: '2009-06-13',
		recursYearly: true,
		remind: true,
		createdAt: 0,
		updatedAt: 0,
		...over
	};
}

beforeEach(() => {
	const { db: freshDb } = testDb();
	db = freshDb;
	db.insert(schema.household).values({ id: H, name: 'H' }).run();
	db.insert(schema.user)
		.values([
			{ id: U1, householdId: H, email: 'u1@x.test', name: 'One' },
			{ id: U2, householdId: H, email: 'u2@x.test', name: 'Two' }
		])
		.run();
	db.insert(schema.contact)
		.values([
			{
				id: 'c-shared',
				householdId: H,
				createdBy: U1,
				visibility: 'shared',
				displayName: 'Shared',
				birthDate: '1985-07-02'
			},
			{
				id: 'c-priv',
				householdId: H,
				createdBy: U1,
				visibility: 'private',
				displayName: 'Private',
				birthDate: '1990-01-15'
			},
			{
				id: 'c-gone',
				householdId: H,
				createdBy: U1,
				visibility: 'shared',
				displayName: 'Gone',
				birthDate: '1930-02-04',
				isDeceased: 1
			}
		])
		.run();
	repo = createDrizzleImportantDateRepository(db);
});

describe('createDrizzleImportantDateRepository', () => {
	it('round-trips a date with its flags intact', async () => {
		await repo.insert(
			date({ id: 'd1', kind: 'custom', label: 'Umzug', recursYearly: false, remind: false })
		);
		const [row] = await repo.listForContactVisibleTo(viewerU1, 'c-shared');
		expect(row).toMatchObject({
			id: 'd1',
			kind: 'custom',
			label: 'Umzug',
			recursYearly: false,
			remind: false
		});
	});

	it('hides the dates of a private contact from everyone but its owner', async () => {
		await repo.insert(date({ id: 'd-priv', contactId: 'c-priv' }));
		expect(await repo.listForContactVisibleTo(viewerU2, 'c-priv')).toHaveLength(0);
		expect(await repo.listForContactVisibleTo(viewerU1, 'c-priv')).toHaveLength(1);
	});

	it('removes a date only from the contact it belongs to', async () => {
		await repo.insert(date({ id: 'd1' }));
		await repo.remove('c-priv', 'd1'); // wrong contact
		expect(await repo.listForContactVisibleTo(viewerU1, 'c-shared')).toHaveLength(1);
		await repo.remove('c-shared', 'd1');
		expect(await repo.listForContactVisibleTo(viewerU1, 'c-shared')).toHaveLength(0);
	});

	it('switches remind on a date of its own contact only, and reports a missing one', async () => {
		await repo.insert(date({ id: 'd1' }));
		expect(await repo.setRemind('c-priv', 'd1', false, 9)).toBe(false); // wrong contact
		expect((await repo.listForContactVisibleTo(viewerU1, 'c-shared'))[0]?.remind).toBe(true);
		expect(await repo.setRemind('c-shared', 'd1', false, 9)).toBe(true);
		expect(await repo.listForContactVisibleTo(viewerU1, 'c-shared')).toMatchObject([
			{ id: 'd1', remind: false, updatedAt: 9 }
		]);
		expect(await repo.setRemind('c-shared', 'd1', true, 10)).toBe(true);
		expect((await repo.listForContactVisibleTo(viewerU1, 'c-shared'))[0]?.remind).toBe(true);
		expect(await repo.setRemind('c-shared', 'nope', true, 10)).toBe(false);
	});

	it('reads the birthday source off the profile', async () => {
		const sources = await repo.listSourcesVisibleTo(viewerU1);
		const shared = sources.find((s) => s.contactId === 'c-shared' && s.kind === 'birthday');
		expect(shared).toMatchObject({
			kind: 'birthday',
			date: '1985-07-02',
			contactName: 'Shared',
			recursYearly: true,
			remind: true,
			isDeceased: false
		});
	});

	it('reads a muted birthday as a source that does not remind', async () => {
		db.update(schema.contact)
			.set({ birthdayMuted: 1 })
			.where(eq(schema.contact.id, 'c-shared'))
			.run();
		const sources = await repo.listSourcesVisibleTo(viewerU1);
		expect(sources.find((s) => s.contactId === 'c-shared' && s.kind === 'birthday')?.remind).toBe(
			false
		);
	});

	it('does not read a birthday from an estimated birth year', async () => {
		db.insert(schema.contact)
			.values({
				id: 'c-estimated',
				householdId: H,
				createdBy: U1,
				visibility: 'shared',
				displayName: 'Roughly',
				birthYearEstimate: '2016'
			})
			.run();
		const sources = await repo.listSourcesVisibleTo(viewerU1);
		expect(sources.some((s) => s.contactId === 'c-estimated')).toBe(false);
		// positive control: the fully dated contact is still there
		expect(sources.some((s) => s.contactId === 'c-shared' && s.kind === 'birthday')).toBe(true);
	});

	it('lists the estimated birth years apart, scoped like every other read', async () => {
		db.insert(schema.contact)
			.values([
				{
					id: 'c-estimated',
					householdId: H,
					createdBy: U1,
					visibility: 'shared',
					displayName: 'Roughly',
					birthYearEstimate: '1992'
				},
				{
					id: 'c-estimated-priv',
					householdId: H,
					createdBy: U1,
					visibility: 'private',
					displayName: 'Secret',
					birthDate: '1980',
					birthDatePrecision: 'year',
					isDeceased: 1
				}
			])
			.run();
		expect(await repo.listBirthEstimatesVisibleTo(viewerU1)).toEqual(
			expect.arrayContaining([
				{ contactId: 'c-estimated', year: '1992', isDeceased: false },
				{ contactId: 'c-estimated-priv', year: '1980', isDeceased: true }
			])
		);
		// A birth date that names a day is no estimate, and the private one stays its owner's.
		expect(await repo.listBirthEstimatesVisibleTo(viewerU2)).toEqual([
			{ contactId: 'c-estimated', year: '1992', isDeceased: false }
		]);
	});

	it('reports a deceased person so the domain can leave them out', async () => {
		const sources = await repo.listSourcesVisibleTo(viewerU1);
		expect(sources.find((s) => s.contactId === 'c-gone')).toMatchObject({ isDeceased: true });
	});

	it('never leaks a private contact into another member sources', async () => {
		await repo.insert(date({ id: 'd-priv', contactId: 'c-priv', kind: 'custom', label: 'X' }));
		const mine = await repo.listSourcesVisibleTo(viewerU1);
		const theirs = await repo.listSourcesVisibleTo(viewerU2);
		expect(mine.some((s) => s.contactId === 'c-priv')).toBe(true);
		expect(theirs.some((s) => s.contactId === 'c-priv')).toBe(false);
		// The other member still sees the shared people, so this is not an empty-result false pass.
		expect(theirs.some((s) => s.contactId === 'c-shared')).toBe(true);
	});

	it('drops both the birthday and the entered dates of an archived contact', async () => {
		// Two queries feed this list, and archiving has to take the contact out of both.
		await repo.insert(date({ id: 'd1', kind: 'anniversary', date: '2009-06-13' }));
		expect(
			(await repo.listSourcesVisibleTo(viewerU1)).filter((s) => s.contactId === 'c-shared')
		).toHaveLength(2);

		db.update(schema.contact)
			.set({ archivedAt: 1_700_000_000_000 })
			.where(eq(schema.contact.id, 'c-shared'))
			.run();

		const after = await repo.listSourcesVisibleTo(viewerU1);
		expect(after.some((s) => s.contactId === 'c-shared')).toBe(false);
		// positive control: everyone else is still on the list.
		expect(after.some((s) => s.contactId === 'c-priv')).toBe(true);
	});

	it('returns the other dates beside the profile birthday, an Other birthday as the muted custom date it is', async () => {
		await repo.insert(date({ id: 'd1', kind: 'anniversary', date: '2009-06-13' }));
		await repo.insert(
			date({ id: 'd2', kind: 'custom', label: 'Other birthday', date: '1984-07-02', remind: false })
		);
		const sources = await repo.listSourcesVisibleTo(viewerU1);
		const forShared = sources.filter((s) => s.contactId === 'c-shared');
		expect(forShared.map((s) => [s.kind, s.dateId, s.remind]).sort()).toEqual([
			['anniversary', 'd1', true],
			['birthday', null, true],
			['custom', 'd2', false]
		]);
	});

	it('refuses a birthday row in the database itself (ADR-152)', async () => {
		expect(() =>
			db
				.insert(schema.importantDate)
				.values({ id: 'd9', contactId: 'c-shared', kind: 'birthday' as never, date: '1985-07-02' })
				.run()
		).toThrow('CHECK constraint failed: important_date_kind');
		expect(await repo.listForContactVisibleTo(viewerU1, 'c-shared')).toEqual([]);
	});
});

describe('estimated birth years', () => {
	const birthOf = (id: string) =>
		db
			.select({
				birthDate: schema.contact.birthDate,
				precision: schema.contact.birthDatePrecision,
				estimate: schema.contact.birthYearEstimate
			})
			.from(schema.contact)
			.where(eq(schema.contact.id, id))
			.get();
	const estimate = (id: string, year: string) =>
		db
			.update(schema.contact)
			.set({ birthDate: null, birthDatePrecision: 'full', birthYearEstimate: year })
			.where(eq(schema.contact.id, id))
			.run();

	it('keeps, replaces and clears an estimate where no day is on record', async () => {
		estimate('c-shared', '1990');
		expect(await repo.setBirthYear(viewerU1, 'c-shared', '1992', 5)).toBe(true);
		expect(birthOf('c-shared')).toEqual({ birthDate: null, precision: 'full', estimate: '1992' });
		expect(await repo.setBirthYear(viewerU1, 'c-shared', null, 6)).toBe(true);
		expect(birthOf('c-shared')).toEqual({ birthDate: null, precision: 'full', estimate: null });
	});

	it('never writes over a day, nor on a person the viewer does not see', async () => {
		expect(await repo.setBirthYear(viewerU1, 'c-shared', '1992', 5)).toBe(false);
		expect(birthOf('c-shared')).toEqual({
			birthDate: '1985-07-02',
			precision: 'full',
			estimate: null
		});
		estimate('c-priv', '1990');
		expect(await repo.setBirthYear(viewerU2, 'c-priv', '1992', 5)).toBe(false);
		expect(birthOf('c-priv')).toEqual({ birthDate: null, precision: 'full', estimate: '1990' });
	});

	it('puts an estimate beside a day without a year, and clears it there', async () => {
		db.update(schema.contact)
			.set({ birthDate: '--07-02', birthDatePrecision: 'month_day' })
			.where(eq(schema.contact.id, 'c-shared'))
			.run();
		expect(await repo.setBirthYear(viewerU1, 'c-shared', '1985', 5)).toBe(true);
		expect(birthOf('c-shared')).toEqual({
			birthDate: '--07-02',
			precision: 'month_day',
			estimate: '1985'
		});
		expect(await repo.setBirthYear(viewerU1, 'c-shared', null, 6)).toBe(true);
		expect(birthOf('c-shared')).toEqual({
			birthDate: '--07-02',
			precision: 'month_day',
			estimate: null
		});
	});
});

describe('the calendar feed over SQLite', () => {
	const feedOf = (viewer: Viewer) =>
		calendarFeed(
			{
				dates: repo,
				todos: { listOpenVisibleTo: async () => [] },
				gifts: { listOpenIdeasVisibleTo: async () => [] },
				plans: { listOpenVisibleTo: async () => [] },
				clock: { now: () => Date.UTC(2026, 10, 1) }
			},
			{
				viewer,
				translate: createTranslator('en'),
				intlLocale: 'en-GB',
				selfContactId: null,
				origin: 'https://stella.example'
			}
		);

	it('carries a private person only in its owner’s feed, and never the deceased', async () => {
		const mine = await feedOf(viewerU1);
		const theirs = await feedOf(viewerU2);
		expect(mine).toContain("SUMMARY:Private's birthday");
		expect(theirs).not.toContain('Private');
		expect(theirs).toContain("SUMMARY:Shared's birthday");
		expect(mine).not.toContain('Gone');
	});

	it('leaves out an Other birthday and a muted birthday, and carries the birthday it replaced (ADR-152)', async () => {
		await repo.insert(
			date({ id: 'd2', kind: 'custom', label: 'Other birthday', date: '1984-11-20', remind: false })
		);
		const before = await feedOf(viewerU1);
		expect(before).toContain("SUMMARY:Shared's birthday");
		expect(before).not.toContain('Other birthday');
		db.update(schema.contact)
			.set({ birthdayMuted: 1 })
			.where(eq(schema.contact.id, 'c-shared'))
			.run();
		const muted = await feedOf(viewerU1);
		expect(muted).not.toContain("SUMMARY:Shared's birthday");
		// Positive control: the private person's birthday is still in the owner's feed.
		expect(muted).toContain("SUMMARY:Private's birthday");
	});
});

describe('a birth value put back', () => {
	const back = {
		birthDate: '1985',
		birthDatePrecision: 'year' as const,
		birthYearEstimate: null,
		updatedAt: 7
	};
	const stored = (id: string) =>
		db.select().from(schema.contact).where(eq(schema.contact.id, id)).get();

	it('is written with its precision and time', async () => {
		await createDrizzleBirthValueStore(db).putBack(viewerU2, 'c-shared', back);
		expect(stored('c-shared')).toMatchObject(back);
	});

	it('keeps an estimate beside a day without a year', async () => {
		const day = { birthDate: '--07-02', birthDatePrecision: 'month_day' as const };
		await createDrizzleBirthValueStore(db).putBack(viewerU2, 'c-shared', {
			...day,
			birthYearEstimate: '1985',
			updatedAt: 7
		});
		expect(stored('c-shared')).toMatchObject({ ...day, birthYearEstimate: '1985', updatedAt: 7 });
	});

	it('is not written on a person the viewer does not see', async () => {
		const before = stored('c-priv');
		await createDrizzleBirthValueStore(db).putBack(viewerU2, 'c-priv', back);
		expect(stored('c-priv')).toEqual(before!);
	});
});

describe('a birthday written against what was read', () => {
	const stored = (id: string) =>
		db.select().from(schema.contact).where(eq(schema.contact.id, id)).get();
	const estimate = {
		birthDate: null,
		birthDatePrecision: 'full' as const,
		birthYearEstimate: '1992',
		birthdayMuted: false
	};
	const read = { birthDate: '1985-07-02', birthYearEstimate: null };

	it('is written while the person still holds what was read', async () => {
		const store = createDrizzleBirthdayStore(db);
		expect(await store.writeBirthday(viewerU2, 'c-shared', estimate, 7, read)).toBe('written');
		expect(stored('c-shared')).toMatchObject({ birthDate: null, birthYearEstimate: '1992' });
	});

	it('is refused, writing nothing, once the birthday changed after it was read', async () => {
		const store = createDrizzleBirthdayStore(db);
		const before = stored('c-shared');
		const stale = { birthDate: null, birthYearEstimate: null };
		expect(await store.writeBirthday(viewerU2, 'c-shared', estimate, 7, stale)).toBe('changed');
		expect(stored('c-shared')).toEqual(before!);
	});

	const kept = {
		id: 'kept',
		contactId: 'c-shared',
		kind: 'custom' as const,
		label: 'Other birthday',
		date: '1985-07-02',
		recursYearly: true,
		remind: false,
		createdAt: 7,
		updatedAt: 7
	};
	const keptRow = () =>
		db.select().from(schema.importantDate).where(eq(schema.importantDate.id, 'kept')).get();

	it('writes what it keeps beside the birthday with it', async () => {
		const store = createDrizzleBirthdayStore(db);
		expect(await store.writeBirthday(viewerU2, 'c-shared', estimate, 7, read, [kept])).toBe(
			'written'
		);
		expect(keptRow()).toEqual({ ...kept, recursYearly: 1, remind: 0 });
	});

	it('keeps nothing beside a birthday it refuses', async () => {
		const store = createDrizzleBirthdayStore(db);
		const stale = { birthDate: null, birthYearEstimate: null };
		expect(await store.writeBirthday(viewerU2, 'c-shared', estimate, 7, stale, [kept])).toBe(
			'changed'
		);
		expect(keptRow()).toBeUndefined();
	});

	it('leaves the birthday as it was when the kept date cannot be written', async () => {
		const store = createDrizzleBirthdayStore(db);
		const before = stored('c-shared');
		const orphan = { ...kept, contactId: 'nobody' };
		await expect(
			store.writeBirthday(viewerU2, 'c-shared', estimate, 7, read, [orphan])
		).rejects.toThrow('FOREIGN KEY constraint failed');
		expect(stored('c-shared')).toEqual(before!);
	});

	it('is not written on a person the viewer does not see', async () => {
		const store = createDrizzleBirthdayStore(db);
		const before = stored('c-priv');
		const priv = { birthDate: '1990-01-15', birthYearEstimate: null };
		expect(await store.writeBirthday(viewerU2, 'c-priv', estimate, 7, priv)).toBe('gone');
		expect(stored('c-priv')).toEqual(before!);
	});
});
