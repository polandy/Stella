import { beforeEach, describe, expect, it } from 'bun:test';
import type { Database } from 'bun:sqlite';
import { eq } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { Viewer } from '../access/visibility';
import { buildArchiveDocument } from '../domain/archive/document';
import { planRestore } from '../domain/archive/restore';
import { createContact } from '../domain/contacts/create-contact';
import { mergeContacts } from '../domain/contacts/remove-contact';
import { setBirthday } from '../domain/contacts/birthday';
import type { StoredDatePrecision } from '../domain/contacts/stored-birth';
import { importViaApi } from '../domain/import/api/api-import';
import { applyContactReview } from '../domain/import/contact-review';
import { englishWording } from '../domain/import/monica/wording.fixture';
import { restoreTrail } from '../domain/testing';
import { fixedClock } from '../domain/testing/clock';
import { sequentialIds } from '../domain/testing/ids';
import { activityWording } from '../i18n/activity-wording';
import { testDb } from '../testing/test-db';
import { createDrizzleApiImportRepository } from './api-import-repository';
import { createDrizzleArchiveRepository } from './archive-repository';
import { createDrizzleContactRepository } from './contact-repository';
import { createDrizzleContactReviewWriter } from './contact-review-writer';
import { createDrizzleContactSourceRepository } from './contact-source-repository';
import {
	createDrizzleBirthdayStore,
	createDrizzleBirthValueStore
} from './important-date-repository';
import { createDrizzleRestoreRepository } from './restore-repository';
import * as schema from './schema';
import { seedRelationshipTypes } from './seed';

// Every writer of a birth date over an estimate (docs/dev/03 §3.4): a date with its year clears it, a day without one leaves it.

interface Columns {
	date: string | null;
	precision: StoredDatePrecision;
	estimate: string | null;
}

const viewer: Viewer = { id: 'u1', householdId: 'h1' };
const NOW = Date.UTC(2026, 11, 20, 9);
const clock = fixedClock(NOW);
const FULL: Columns = { date: '2015-05-20', precision: 'full', estimate: null };
const DAY: Columns = { date: '--05-20', precision: 'month_day', estimate: '2015' };
const ESTIMATE: Columns = { date: null, precision: 'full', estimate: '2015' };

let db: BunSQLiteDatabase<typeof schema>;
let sqlite: Database;

const birthOf = (id: string) =>
	db
		.select({
			date: schema.contact.birthDate,
			precision: schema.contact.birthDatePrecision,
			estimate: schema.contact.birthYearEstimate
		})
		.from(schema.contact)
		.where(eq(schema.contact.id, id))
		.get();

const seed = (into: typeof db, id: string, birth: Partial<typeof schema.contact.$inferInsert>) =>
	into
		.insert(schema.contact)
		.values({ id, householdId: 'h1', createdBy: 'u1', displayName: id, firstName: id, ...birth })
		.run();

function household() {
	const made = testDb();
	seedRelationshipTypes(made.db);
	made.db.insert(schema.household).values({ id: 'h1', name: 'H' }).run();
	made.db
		.insert(schema.user)
		.values({ id: 'u1', householdId: 'h1', email: 'u1@x.test', name: 'U', role: 'admin' })
		.run();
	return made;
}

beforeEach(() => {
	({ db, sqlite } = household());
	seed(db, 'ida', { birthYearEstimate: '2015' });
});

describe('a new person', () => {
	const create = (birth: { birthDate?: string; birthYearEstimate?: string }) =>
		createContact(
			{ contacts: createDrizzleContactRepository(db), clock, ids: sequentialIds() },
			{ userId: 'u1', householdId: 'h1', defaultVisibility: 'shared', locale: 'en' },
			{ firstName: 'Nora', lastName: 'Example', ...birth }
		);

	it('is stored with an estimate in its own column', async () => {
		expect(birthOf(await create({ birthYearEstimate: '2015' }))).toEqual(ESTIMATE);
	});

	it('is stored with a full date alone when both are given', async () => {
		const id = await create({ birthDate: '2015-05-20', birthYearEstimate: '2015' });
		expect(birthOf(id)).toEqual(FULL);
	});

	it('comes from the import API with the date as sent', async () => {
		const sent = (ref: string, birthDate: string) => ({
			...{ ref, displayName: null, firstName: ref, lastName: 'Example', nickname: null },
			...{ description: null, birthDate, fields: [] }
		});
		const outcome = await importViaApi(
			{
				imports: createDrizzleApiImportRepository(db, activityWording),
				clock,
				ids: sequentialIds()
			},
			{ userId: 'u1', householdId: 'h1', defaultVisibility: 'shared' },
			{
				source: 'club',
				visibility: null,
				people: [sent('nora', '2015-05-20'), sent('odo', '--05-20')],
				relationships: [],
				circles: []
			},
			{ dryRun: false, locale: 'en' }
		);
		expect(outcome).toMatchObject({ ok: true });
		expect(birthOf('api~club~p~nora')).toEqual(FULL);
		expect(birthOf('api~club~p~odo')).toEqual({ ...DAY, estimate: null });
	});
});

describe('a card read for a person with an estimate', () => {
	const review = (bday: string) =>
		applyContactReview(
			{
				sources: createDrizzleContactSourceRepository(db),
				writer: createDrizzleContactReviewWriter(db, activityWording),
				clock,
				ids: sequentialIds()
			},
			{
				viewer,
				text: [
					'BEGIN:VCARD',
					'VERSION:3.0',
					'UID:c1',
					'FN:ida',
					'N:;ida;;;',
					bday,
					'END:VCARD'
				].join('\r\n'),
				answers: new Map([['c1', { kind: 'same', personId: 'ida', takeCard: ['birthday'] }]]),
				visibility: 'shared',
				wording: englishWording,
				locale: 'en'
			}
		);

	it('clears it with a full date', async () => {
		await review('BDAY:2015-05-20');
		expect(birthOf('ida')).toEqual(FULL);
	});

	it('leaves it beside a day without a year', async () => {
		await review('BDAY:--0520');
		expect(birthOf('ida')).toEqual(DAY);
	});
});

describe('a merge into a person with an estimate', () => {
	const merge = () =>
		mergeContacts(
			{ contacts: createDrizzleContactRepository(db), clock, ids: sequentialIds() },
			{ ...viewer, isAdmin: true },
			'ida',
			'dup'
		);

	it('clears it with a full date', async () => {
		seed(db, 'dup', { birthDate: '2015-05-20' });
		expect(await merge()).toBe(true);
		expect(birthOf('ida')).toEqual(FULL);
	});

	it('leaves it beside a day without a year', async () => {
		seed(db, 'dup', { birthDate: '--05-20', birthDatePrecision: 'month_day' });
		expect(await merge()).toBe(true);
		expect(birthOf('ida')).toEqual(DAY);
	});

	it('brings the other’s estimate to a person without a birth date', async () => {
		db.update(schema.contact).set({ birthYearEstimate: null }).run();
		seed(db, 'dup', { birthYearEstimate: '2015' });
		expect(await merge()).toBe(true);
		expect(birthOf('ida')).toEqual(ESTIMATE);
	});
});

describe('the date and undo writers', () => {
	const setBirthdayTo = (contactId: string, date: string | null) =>
		setBirthday(
			{
				contacts: createDrizzleContactRepository(db),
				birthdays: createDrizzleBirthdayStore(db),
				clock
			},
			viewer,
			{ contactId, date }
		);

	it('clear it for a birthday that names its year, and keep it beside one without', async () => {
		await setBirthdayTo('ida', '--05-20');
		expect(birthOf('ida')).toEqual(DAY);
		await setBirthdayTo('ida', '2015-05-20');
		expect(birthOf('ida')).toEqual(FULL);
	});

	it('clear it with the birthday when the birthday is removed', async () => {
		await setBirthdayTo('ida', '--05-20');
		await setBirthdayTo('ida', null);
		expect(birthOf('ida')).toEqual({ date: null, precision: 'full', estimate: null });
	});

	it.each([
		['a full date, which clears it', '2015-05-20', 'full', null, FULL],
		['nothing, which clears it', null, 'full', null, { ...ESTIMATE, estimate: null }],
		['an earlier estimate', '2014', 'age', '2014', { ...ESTIMATE, estimate: '2014' }],
		['a day with the estimate beside it', '--05-20', 'month_day', '2015', DAY]
	] as const)(
		'put back %s',
		async (_, birthDate, birthDatePrecision, birthYearEstimate, expected) => {
			await createDrizzleBirthValueStore(db).putBack(viewer, 'ida', {
				birthDate,
				birthDatePrecision,
				birthYearEstimate,
				updatedAt: 5
			});
			expect(birthOf('ida')).toEqual(expected);
		}
	);
});

describe('an archive', () => {
	/** Restores `document` into an empty household and hands back its database. */
	async function restored(document: unknown) {
		const target = household();
		const repo = createDrizzleRestoreRepository(
			target.db,
			target.sqlite,
			activityWording,
			sequentialIds()
		);
		const plan = planRestore({ ids: sequentialIds(), clock }, document, {
			householdId: 'h1',
			actorId: 'u1',
			locale: 'en',
			...(await repo.readTarget('h1'))
		});
		await repo.applyRestore(plan, restoreTrail('h1', 'u1'));
		db = target.db;
		sqlite = target.sqlite;
	}
	const exported = async () =>
		buildArchiveDocument(await createDrizzleArchiveRepository(db, sqlite).readHousehold('h1'), NOW);
	const written = (birth: object) => ({
		format: 'stella-archive',
		version: 1,
		household: 'H',
		people: [{ id: 'old', display_name: 'Old', ...birth }]
	});

	it.each<[string, Record<string, string>, Columns]>([
		['an old estimate', { birth_date: '2015', birth_date_precision: 'age' }, ESTIMATE],
		[
			'an estimate beside a day',
			{ birth_date: '--05-20', birth_date_precision: 'month_day', birth_year_estimate: '2015' },
			DAY
		],
		[
			'a full date, which leaves no estimate',
			{ birth_date: '2015-05-20', birth_date_precision: 'full', birth_year_estimate: '2015' },
			FULL
		],
		[
			'a year, which leaves no estimate',
			{ birth_date: '2015', birth_date_precision: 'year', birth_year_estimate: '2014' },
			{ date: '2015', precision: 'year', estimate: null }
		],
		['an estimate alone', { birth_year_estimate: '2015' }, ESTIMATE],
		['no birth date', {}, { ...ESTIMATE, estimate: null }]
	])('restores %s', async (_, birth, expected) => {
		await restored(written(birth));
		expect(birthOf('old')).toEqual(expected);
	});

	it('carries every birth date out and back in', async () => {
		seed(db, 'day', {
			birthDate: '--05-20',
			birthDatePrecision: 'month_day',
			birthYearEstimate: '2015'
		});
		seed(db, 'full', { birthDate: '2015-05-20' });
		const document = await exported();
		const births = Object.fromEntries(
			document.people.map((p) => [
				p.id,
				[p.birth_date, p.birth_date_precision, p.birth_year_estimate]
			])
		);
		expect(births).toEqual({
			ida: ['2015', 'age', undefined],
			day: ['--05-20', 'month_day', '2015'],
			full: ['2015-05-20', 'full', undefined]
		});

		await restored(document);

		expect(['ida', 'day', 'full'].map(birthOf)).toEqual([ESTIMATE, DAY, FULL]);
		expect(await exported()).toMatchObject({ people: document.people });
	});
});
