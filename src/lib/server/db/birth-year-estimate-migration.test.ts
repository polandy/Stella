import { beforeEach, describe, expect, it } from 'bun:test';
import { Database } from 'bun:sqlite';
import { drizzle, type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PartialDate } from '../../dates/partial-date';
import { closeFamily } from '../../people/brief';
import { buildArchiveDocument } from '../domain/archive/document';
import { undoChangeSet } from '../domain/change-sets/change-sets';
import { fixedClock } from '../domain/testing/clock';
import { sequentialIds } from '../domain/testing/ids';
import { activityWording } from '../i18n/activity-wording';
import { createServices } from '../services/app-services';
import { readShellPeople } from '../shell-people';
import { testConfig } from '../testing/test-config';
import { createDrizzleApiImportRepository } from './api-import-repository';
import { createDrizzleArchiveRepository } from './archive-repository';
import { createDrizzleContactSourceRepository } from './contact-source-repository';
import { createDrizzleImportantDateRepository } from './important-date-repository';
import { migrate } from './migrate';
import { readLinkedPeople } from './nextcloud-linked-people';
import * as schema from './schema';
import { seedRelationshipTypes } from './seed';
import { createDrizzleTagListReads } from './tag-list-reads';

// An estimated birth year moves to its own column (docs/dev/03 §3.4) and every read shows it as before; one failing row keeps the whole database as it was.

const MIGRATIONS = './drizzle';
const TAG = '0059_birth_year_estimate';
const viewer = { id: 'u1', householdId: 'h1' };
const TODAY = '2026-12-20';
const WRITTEN = 7;
const ESTIMATE = { birthDate: '2015', birthDatePrecision: 'age', recordedBirth: '2015' };
const BIRTH: PartialDate = { value: '2015', precision: 'age' };

interface Journal {
	entries: { tag: string }[];
}

function migrationsBefore(tag: string): string {
	const folder = mkdtempSync(join(tmpdir(), 'stella-migrations-'));
	cpSync(MIGRATIONS, folder, { recursive: true });
	const journalPath = join(folder, 'meta', '_journal.json');
	const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as Journal;
	const at = journal.entries.findIndex((entry) => entry.tag === tag);
	if (at < 0) throw new Error(`no migration ${tag}`);
	journal.entries = journal.entries.slice(0, at);
	writeFileSync(journalPath, JSON.stringify(journal));
	return folder;
}

let sqlite: Database;
let db: BunSQLiteDatabase<typeof schema>;

const run = (statement: string, ...values: (string | number | null)[]) =>
	void sqlite.query(statement).run(...values);
const contacts = () => sqlite.query('SELECT * FROM contact ORDER BY id').all();
const migrateAll = () => migrate(db, { migrationsFolder: MIGRATIONS });

// Plain SQL: the schema as it is today names the new column.
const person = (id: string, birthDate: string | null, precision: string, archivedAt?: number) =>
	run(
		`INSERT INTO contact (id, household_id, created_by, visibility, display_name, birth_date,
			birth_date_precision, archived_at, created_at, updated_at)
		 VALUES (?, 'h1', 'u1', 'shared', ?, ?, ?, ?, 1, ?)`,
		id,
		id,
		birthDate,
		precision,
		archivedAt ?? null,
		WRITTEN
	);

const services = () =>
	createServices({
		config: testConfig(),
		db,
		sqlite,
		clock: fixedClock(Date.parse(`${TODAY}T09:00:00Z`)),
		ids: sequentialIds(),
		version: '1.0.0'
	});

beforeEach(() => {
	sqlite = new Database(':memory:');
	sqlite.exec('PRAGMA foreign_keys = ON;');
	db = drizzle(sqlite, { schema });
	migrate(db, { migrationsFolder: migrationsBefore(TAG) });
	seedRelationshipTypes(db);
	run(`INSERT INTO household (id, name) VALUES ('h1', 'H')`);
	run(`INSERT INTO user (id, household_id, email, name) VALUES ('u1', 'h1', 'u1@x.test', 'U')`);
	person('ida', '2015', 'age');
	person('kim', '2011', 'age', 5);
	person('ben', '1980-03-04', 'full');
	person('cleo', '--05-06', 'month_day');
	person('dan', '1975', 'year');
	person('eva', null, 'full');
});

describe(TAG, () => {
	it('moves every estimate, leaves every other birth date and keeps updated_at', () => {
		migrateAll();

		expect(
			sqlite
				.query(
					`SELECT id, birth_date AS date, birth_date_precision AS precision,
						birth_year_estimate AS estimate, updated_at AS at FROM contact ORDER BY id`
				)
				.all()
		).toEqual([
			{ id: 'ben', date: '1980-03-04', precision: 'full', estimate: null, at: WRITTEN },
			{ id: 'cleo', date: '--05-06', precision: 'month_day', estimate: null, at: WRITTEN },
			{ id: 'dan', date: '1975', precision: 'year', estimate: null, at: WRITTEN },
			{ id: 'eva', date: null, precision: 'full', estimate: null, at: WRITTEN },
			{ id: 'ida', date: null, precision: 'full', estimate: '2015', at: WRITTEN },
			{ id: 'kim', date: null, precision: 'full', estimate: '2011', at: WRITTEN }
		]);
	});

	it('leaves the database unchanged when one row cannot be moved', () => {
		run(`CREATE TRIGGER stop BEFORE UPDATE ON contact WHEN old.id = 'kim'
			BEGIN SELECT RAISE(ABORT, 'stopped at kim'); END`);
		const before = [contacts(), sqlite.query('SELECT * FROM sqlite_master').all()];

		expect(failure(migrateAll)).toContain('stopped at kim');

		expect([contacts(), sqlite.query('SELECT * FROM sqlite_master').all()]).toEqual(before);
	});

	it.each([
		['the precision age', '2015', 'age', null, 'contact_birth_date_precision'],
		['an estimate beside a full date', '2015-01-02', 'full', '2015', 'contact_birth_year_estimate'],
		['an estimate beside a year', '2015', 'year', '2015', 'contact_birth_year_estimate']
	])('refuses %s, inserted or updated', (_, date, precision, estimate, rule) => {
		migrateAll();
		const refused = new RegExp(`CHECK constraint failed: ${rule}`);

		expect(() =>
			run(
				`INSERT INTO contact (id, household_id, created_by, display_name, birth_date,
					birth_date_precision, birth_year_estimate) VALUES ('x', 'h1', 'u1', 'x', ?, ?, ?)`,
				date,
				precision,
				estimate
			)
		).toThrow(refused);
		expect(() =>
			run(
				`UPDATE contact SET birth_date = ?, birth_date_precision = ?, birth_year_estimate = ?
				 WHERE id = 'eva'`,
				date,
				precision,
				estimate
			)
		).toThrow(refused);
	});

	it('refuses a date with its year put beside an estimate, and takes a day without one', () => {
		migrateAll();

		expect(() => run(`UPDATE contact SET birth_date = '2015-01-02' WHERE id = 'ida'`)).toThrow(
			/CHECK constraint failed: contact_birth_year_estimate/
		);
		run(
			`UPDATE contact SET birth_date = '--01-02', birth_date_precision = 'month_day' WHERE id = 'ida'`
		);
		expect(() => run(`UPDATE contact SET birth_date_precision = 'full' WHERE id = 'ida'`)).toThrow(
			/CHECK constraint failed: contact_birth_year_estimate/
		);
	});
});

describe('a person with only an estimate, after the migration', () => {
	it('has the same birth on the person page, in the lists and in the pickers', async () => {
		run(`INSERT INTO tag (id, household_id, name) VALUES ('t1', 'h1', 'Choir')`);
		run(`INSERT INTO contact_tag (contact_id, tag_id) VALUES ('ida', 't1')`);
		migrateAll();
		const { people } = services();

		expect(await people.contacts.findByIdVisibleTo(viewer, 'ida')).toMatchObject(ESTIMATE);
		const listed = { birthDate: '2015', recordedBirth: '2015' };
		const { directory } = people.contactDirectoryDeps;
		expect((await directory.listVisibleTo(viewer)).find((p) => p.id === 'ida')).toMatchObject(
			listed
		);
		expect(await directory.listArchivedVisibleTo(viewer)).toMatchObject([
			{ id: 'kim', birthDate: '2011', recordedBirth: '2011' }
		]);
		expect(
			await createDrizzleTagListReads(db).listContactsByTagVisibleTo(viewer, 't1')
		).toMatchObject([{ id: 'ida', ...listed }]);
		const shell = await readShellPeople(people, {
			...viewer,
			email: 'u1@x.test',
			name: 'U',
			role: 'member',
			locale: null,
			selfContactId: null,
			blurPrivate: true
		});
		expect(shell.people.find((p) => p.id === 'ida')).toMatchObject(listed);
	});

	it('has the same age in the brief and names no birthday', async () => {
		migrateAll();
		const dates = createDrizzleImportantDateRepository(db);
		const birthEstimates = await dates.listBirthEstimatesVisibleTo(viewer);

		expect(birthEstimates.sort((a, b) => a.year.localeCompare(b.year))).toEqual([
			{ contactId: 'dan', year: '1975', isDeceased: false },
			{ contactId: 'ida', year: '2015', isDeceased: false }
		]);
		const birthdays = await dates.listSourcesVisibleTo(viewer);
		expect(birthdays.map((source) => source.contactId).sort()).toEqual(['ben', 'cleo']);
		const child = {
			personId: 'ida',
			displayName: 'ida',
			term: 'step-child' as const,
			variant: 'neutral' as const
		};
		expect(
			closeFamily(
				{ ties: [], tieWording: {}, derivedKin: [child], birthdays, birthEstimates },
				TODAY
			)
		).toMatchObject([{ id: 'ida', age: 11, ageEstimated: true }]);
	});

	it('has the same birth behind gifts, ideas for several and outings', async () => {
		run(
			`INSERT INTO gift_group (id, household_id, created_by, title) VALUES ('gg', 'h1', 'u1', 'Kite')`
		);
		run(
			`INSERT INTO gift (id, contact_id, created_by, state, title, when_kind, when_age, group_id)
			 VALUES ('g1', 'ida', 'u1', 'idea', 'Kite', 'at_age', 12, 'gg')`
		);
		run(
			`INSERT INTO activity_idea (id, contact_id, created_by, title, when_kind, when_age)
			 VALUES ('p1', 'ida', 'u1', 'Zoo', 'at_age', 12)`
		);
		migrateAll();
		const { gifts, plans } = services();

		expect(await gifts.gifts.listOpenIdeasVisibleTo(viewer)).toMatchObject([
			{ id: 'g1', birth: BIRTH }
		]);
		expect((await gifts.giftGroupDeps.groups.findVisibleTo(viewer, 'gg'))?.gifts).toMatchObject([
			{ id: 'g1', birth: BIRTH }
		]);
		expect(await plans.planDeps.plans.listOpenVisibleTo(viewer)).toMatchObject([
			{ id: 'p1', birth: BIRTH }
		]);
	});

	it('has the same year in the kinship rules and the questions, and none printed in the tree', async () => {
		migrateAll();
		const { relationships } = services();
		const kinship = await relationships.kinship.loadKinshipGraphVisibleTo(viewer);
		expect(kinship.people.find((p) => p.id === 'ida')?.birthDate).toBe('2015');

		const family = await relationships.graph.loadVisibleGraphWithKinship(viewer);
		expect(family.kinship.people.find((p) => p.id === 'ida')?.birthDate).toBe('2015');
		const born = Object.fromEntries(family.graph.nodes.map((node) => [node.id, node.born]));
		expect(born).toMatchObject({ ben: 1980, dan: 1975 });
		expect(born.ida).toBeUndefined();
	});

	it('has the same birth where cards and imports are matched', async () => {
		run(
			`INSERT INTO contact_source_link (household_id, source, external_uid, contact_id, state,
				card_name, card_hash, answered_by, answered_at)
			 VALUES ('h1', 'nextcloud:book', 'card-1', 'ida', 'linked', 'ida', 'h', 'u1', 1)`
		);
		migrateAll();

		const matchable = await createDrizzleContactSourceRepository(db).matchablePeople(viewer);
		expect(matchable.find((p) => p.id === 'ida')?.birthday).toEqual(BIRTH);
		expect(matchable.find((p) => p.id === 'eva')?.birthday).toBeNull();
		expect(readLinkedPeople(db, viewer, 'nextcloud:book').get('card-1')?.birthday).toEqual(BIRTH);
		const household = await createDrizzleApiImportRepository(db, activityWording).readHousehold(
			viewer,
			{ contactIds: ['ida'], circleIds: [], homeIds: [] }
		);
		expect(household.people.get('ida')?.birthDate).toBe('2015');
	});

	it('is exported as a year with age, which an older version reads', async () => {
		migrateAll();
		const snapshot = await createDrizzleArchiveRepository(db, sqlite).readHousehold('h1');
		const ida = buildArchiveDocument(snapshot, 1).people.find((p) => p.id === 'ida');
		expect(ida).toMatchObject({ birth_date: '2015', birth_date_precision: 'age' });
		expect(ida).not.toHaveProperty('birth_year_estimate');
	});
});

it('an undo step stored before the migration puts the estimate back, with its time', async () => {
	run(`UPDATE contact SET birth_date = '2016', updated_at = 9 WHERE id = 'ida'`);
	const inverse = {
		type: 'contact.birthEstimate',
		contactId: 'ida',
		recordId: 'ida',
		title: '2016',
		written: '{"birthDate":"2016","birthDatePrecision":"age"}',
		dates: [],
		fields: [],
		birth: {
			before: { birthDate: '2015', birthDatePrecision: 'age', updatedAt: WRITTEN },
			after: { birthDate: '2016', birthDatePrecision: 'age', updatedAt: 9 }
		}
	};
	run(
		`INSERT INTO change_set (id, household_id, member_id, created_at, inverse)
		 VALUES ('set-1', 'h1', 'u1', ?, ?)`,
		Date.parse(`${TODAY}T08:00:00Z`),
		JSON.stringify([inverse])
	);
	migrateAll();

	const actor = { userId: 'u1', householdId: 'h1', locale: 'en' as const };
	const { changeSetDeps } = services().changeSets;
	expect(await undoChangeSet(changeSetDeps, actor, { id: 'set-1' })).toEqual({
		status: 'undone',
		kept: []
	});
	expect(
		sqlite
			.query(
				`SELECT birth_date AS date, birth_date_precision AS precision,
					birth_year_estimate AS estimate, updated_at AS at FROM contact WHERE id = 'ida'`
			)
			.get()
	).toEqual({ date: null, precision: 'full', estimate: '2015', at: WRITTEN });
});

/** Drizzle wraps what SQLite said in `cause`. */
function failure(work: () => void): string {
	try {
		work();
	} catch (error) {
		return String((error as Error).cause);
	}
	throw new Error('the migration ran through');
}
