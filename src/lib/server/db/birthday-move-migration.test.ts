import { beforeEach, describe, expect, it } from 'bun:test';
import { Database } from 'bun:sqlite';
import { drizzle, type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { moveBirthdayRows, otherBirthdayName } from '../domain/dates/birthday-move';
import { MOVE_CASES } from '../domain/dates/birthday-move.fixture';
import { withoutBirthday } from './birthday-move';
import { migrate } from './migrate';
import { migrate as drizzleMigrate } from 'drizzle-orm/bun-sqlite/migrator';
import * as schema from './schema';

// Migration 0060 moves every birthday row into the profile by the one rule (ADR-152), all or nothing, and keeps new ones out.

const MIGRATIONS = './drizzle';
const TAG = '0060_birthday_in_profile';
const NOW = 5_000;
const WRITTEN = 7;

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
const migrateAll = () => migrate(db, { migrationsFolder: MIGRATIONS, now: NOW });

const person = (
	id: string,
	birth: { birthDate: string | null; birthDatePrecision: string; birthYearEstimate: string | null },
	createdBy = 'u1'
) =>
	run(
		`INSERT INTO contact (id, household_id, created_by, visibility, display_name, birth_date,
			birth_date_precision, birth_year_estimate, created_at, updated_at)
		 VALUES (?, 'h1', ?, 'shared', ?, ?, ?, ?, 1, ?)`,
		id,
		createdBy,
		id,
		birth.birthDate,
		birth.birthDatePrecision,
		birth.birthYearEstimate,
		WRITTEN
	);

const birthdayRow = (
	contactId: string,
	row: {
		id: string;
		date: string;
		label: string | null;
		recursYearly: boolean;
		remind: boolean;
		updatedAt: number;
	}
) =>
	run(
		`INSERT INTO important_date (id, contact_id, kind, label, date, recurs_yearly, remind, created_at, updated_at)
		 VALUES (?, ?, 'birthday', ?, ?, ?, ?, 3, ?)`,
		row.id,
		contactId,
		row.label,
		row.date,
		row.recursYearly ? 1 : 0,
		row.remind ? 1 : 0,
		row.updatedAt
	);

const profiles = () =>
	sqlite
		.query(
			`SELECT id, birth_date AS birthDate, birth_date_precision AS birthDatePrecision,
				birth_year_estimate AS birthYearEstimate, birthday_muted AS muted, updated_at AS at
			 FROM contact ORDER BY id`
		)
		.all();
const dates = () =>
	sqlite
		.query(
			`SELECT id, contact_id AS contactId, kind, label, date, recurs_yearly AS recurs, remind
			 FROM important_date ORDER BY contact_id, id`
		)
		.all();

const failure = (act: () => void): string => {
	try {
		act();
	} catch (err) {
		return `${String(err)} ${String((err as Error).cause)}`;
	}
	throw new Error('did not fail');
};

/** A moved person's linked card, an unmoved person's linked card and the book's sync token. */
function linkedCard() {
	const card = (href: string, uid: string) =>
		run(
			`INSERT INTO nextcloud_card (household_id, source, href, uid, etag, vcard, stella_hash)
		 VALUES ('h1', 'nextcloud:family', ?, ?, 'e1', ?, 'hash')`,
			href,
			uid,
			`BEGIN:VCARD\r\nUID:${uid}\r\nFN:${uid}\r\nBDAY:19840312\r\nitem1.BDAY:19840312\r\nEND:VCARD`
		);
	const link = (uid: string, contactId: string) =>
		run(
			`INSERT INTO contact_source_link (household_id, source, external_uid, contact_id, state, card_name, card_hash, answered_by, answered_at)
		 VALUES ('h1', 'nextcloud:family', ?, ?, 'linked', ?, 'h', 'u1', 1)`,
			uid,
			contactId,
			uid
		);
	card('/a.vcf', 'ua');
	card('/b.vcf', 'ub');
	link('ua', 'p-year-otherday');
	link('ub', 'p-none');
	run(
		`INSERT INTO nextcloud_sync (household_id, source, sync_token, synced_at) VALUES ('h1', 'nextcloud:family', 't9', 1)`
	);
}

function fresh() {
	sqlite = new Database(':memory:');
	sqlite.exec('PRAGMA foreign_keys = ON;');
	db = drizzle(sqlite, { schema });
	migrate(db, { migrationsFolder: migrationsBefore(TAG) });
	run(`INSERT INTO household (id, name) VALUES ('h1', 'H')`);
	run(
		`INSERT INTO user (id, household_id, email, name, locale_pref) VALUES ('u1', 'h1', 'u1@x.test', 'U', 'en')`
	);
	run(
		`INSERT INTO user (id, household_id, email, name, locale_pref) VALUES ('u2', 'h1', 'u2@x.test', 'V', 'de')`
	);
	for (const c of MOVE_CASES) {
		person(c.id, c.profile);
		for (const row of c.rows) birthdayRow(c.id, row);
	}
}

beforeEach(fresh);

describe(TAG, () => {
	it('moves every case by the rule and keeps updated_at', () => {
		migrateAll();

		const expected = MOVE_CASES.map((c) => {
			const { profile } = moveBirthdayRows(
				{ ...c.profile, birthdayMuted: false },
				c.rows,
				otherBirthdayName('en')
			);
			const { birthdayMuted, ...birth } = profile;
			return { id: c.id, ...birth, muted: birthdayMuted ? 1 : 0, at: WRITTEN };
		}).sort((a, b) => a.id.localeCompare(b.id));
		expect(profiles()).toEqual(expected);
		expect(dates()).toEqual(
			MOVE_CASES.flatMap((c) =>
				moveBirthdayRows(
					{ ...c.profile, birthdayMuted: false },
					c.rows,
					otherBirthdayName('en')
				).others.map((other) => ({
					id: other.id,
					contactId: c.id,
					kind: 'custom',
					label: other.label,
					date: other.date,
					recurs: other.recursYearly ? 1 : 0,
					remind: 0
				}))
			).sort((a, b) => a.contactId.localeCompare(b.contactId) || a.id.localeCompare(b.id))
		);
	});

	it('spot-checks the result against the table, so the rule cannot drift unseen', () => {
		migrateAll();
		const of = (id: string) => (profiles() as { id: string }[]).find((p) => p.id === id);

		expect(of('p-day-fullother')).toMatchObject({
			birthDate: '1984-03-12',
			birthDatePrecision: 'full'
		});
		expect(of('p-leap-year')).toMatchObject({ birthDate: '--02-29', birthYearEstimate: '1983' });
		expect(of('p-muted')).toMatchObject({ birthDate: '1984-03-12', muted: 1 });
		expect(dates()).toContainEqual({
			id: 'd06-profile',
			contactId: 'p-year-otheryear',
			kind: 'custom',
			label: 'Other birthday: 1980',
			date: '--03-12',
			recurs: 1,
			remind: 0
		});
	});

	it('names a kept value in the language of the member who created the person', () => {
		person(
			'p-german',
			{ birthDate: '1985-07-01', birthDatePrecision: 'full', birthYearEstimate: null },
			'u2'
		);
		birthdayRow('p-german', {
			id: 'g1',
			date: '1984-03-12',
			label: null,
			recursYearly: true,
			remind: true,
			updatedAt: 1
		});
		migrateAll();

		expect(dates()).toContainEqual(
			expect.objectContaining({ id: 'g1-profile', label: 'Anderer Geburtstag' })
		);
	});

	it('leaves no birthday row behind, and a second start writes nothing', () => {
		migrateAll();
		const once = [profiles(), dates()];

		migrateAll();

		expect(
			sqlite.query(`SELECT count(*) AS n FROM important_date WHERE kind = 'birthday'`).get()
		).toEqual({ n: 0 });
		expect([profiles(), dates()]).toEqual(once);
	});

	it('rolls the whole step back when it fails midway, and the next start finishes it the same way', () => {
		// The SQL half is in; the stop comes inside the TypeScript step.
		drizzleMigrate(db, { migrationsFolder: MIGRATIONS });
		linkedCard();
		run(
			`INSERT INTO change_set (id, household_id, member_id, created_at, inverse) VALUES ('s', 'h1', 'u1', 900, ?)`,
			JSON.stringify([{ type: 'date.add', dates: [{ id: 'x', kind: 'birthday' }] }])
		);
		const everything = () => [
			profiles(),
			dates(),
			sqlite.query('SELECT * FROM change_set').all(),
			sqlite.query('SELECT * FROM nextcloud_card').all(),
			sqlite.query('SELECT * FROM nextcloud_sync').all(),
			sqlite
				.query(
					`SELECT name FROM sqlite_master WHERE type = 'trigger' AND name <> 'stop' ORDER BY name`
				)
				.all()
		];
		run(`CREATE TRIGGER stop BEFORE INSERT ON important_date WHEN new.id = 'd21'
			BEGIN SELECT RAISE(ABORT, 'stopped at d21'); END`);
		const before = everything();

		expect(failure(migrateAll)).toContain('stopped at d21');
		expect(everything()).toEqual(before);

		run('DROP TRIGGER stop');
		migrateAll();
		const resumed = everything();
		expect(dates()).toContainEqual(expect.objectContaining({ id: 'd21', kind: 'custom' }));

		fresh();
		linkedCard();
		run(
			`INSERT INTO change_set (id, household_id, member_id, created_at, inverse) VALUES ('s', 'h1', 'u1', 900, ?)`,
			JSON.stringify([{ type: 'date.add', dates: [{ id: 'x', kind: 'birthday' }] }])
		);
		migrateAll();
		expect(everything()).toEqual(resumed);
	});

	it('lets undo steps that would put a birthday row back expire, and keeps the others', () => {
		const step = (id: string, inverse: unknown) =>
			run(
				`INSERT INTO change_set (id, household_id, member_id, created_at, inverse) VALUES (?, 'h1', 'u1', 900, ?)`,
				id,
				JSON.stringify(inverse)
			);
		step('replaced', [{ type: 'date.add', dates: [{ id: 'x', kind: 'birthday' }] }]);
		step('written', [
			{ type: 'date.add', written: JSON.stringify({ kind: 'birthday' }), dates: [] }
		]);
		step('other', [{ type: 'date.add', written: JSON.stringify({ kind: 'custom' }), dates: [] }]);

		migrateAll();

		expect(sqlite.query('SELECT id, created_at AS at FROM change_set ORDER BY id').all()).toEqual([
			{ id: 'other', at: 900 },
			{ id: 'replaced', at: 0 },
			{ id: 'written', at: 0 }
		]);
	});

	it('forgets the birthday of a moved, linked card and reads the book in full; other cards stay', () => {
		linkedCard();

		migrateAll();

		expect(
			sqlite.query('SELECT href, etag, vcard FROM nextcloud_card ORDER BY href').all()
		).toEqual([
			{
				href: '/a.vcf',
				etag: '',
				vcard: 'BEGIN:VCARD\r\nUID:ua\r\nFN:ua\r\nitem1.BDAY:19840312\r\nEND:VCARD'
			},
			{
				href: '/b.vcf',
				etag: 'e1',
				vcard: 'BEGIN:VCARD\r\nUID:ub\r\nFN:ub\r\nBDAY:19840312\r\nitem1.BDAY:19840312\r\nEND:VCARD'
			}
		]);
		expect(sqlite.query('SELECT sync_token AS token FROM nextcloud_sync').get()).toEqual({
			token: null
		});
	});

	describe('keeps birthday rows and a muted switch without a day out', () => {
		beforeEach(() => migrateAll());
		const refused = (rule: string) => new RegExp(`CHECK constraint failed: ${rule}`);

		it('refuses a new birthday row, inserted or updated', () => {
			expect(() =>
				run(
					`INSERT INTO important_date (id, contact_id, kind, date) VALUES ('n1', 'p-none', 'birthday', '--01-02')`
				)
			).toThrow(refused('important_date_kind'));
			run(
				`INSERT INTO important_date (id, contact_id, kind, label, date) VALUES ('n2', 'p-none', 'custom', 'X', '--01-02')`
			);
			expect(() => run(`UPDATE important_date SET kind = 'birthday' WHERE id = 'n2'`)).toThrow(
				refused('important_date_kind')
			);
		});

		it('refuses a muted switch without a day, and takes one beside a day without a year', () => {
			expect(() =>
				run(`UPDATE contact SET birthday_muted = 1 WHERE id = 'p-year-sameyear' AND 0`)
			).not.toThrow();
			run(
				`UPDATE contact SET birth_date = '1990', birth_date_precision = 'year' WHERE id = 'p-none'`
			);
			expect(() => run(`UPDATE contact SET birthday_muted = 1 WHERE id = 'p-none'`)).toThrow(
				refused('contact_birthday_muted')
			);
			expect(() =>
				run(
					`INSERT INTO contact (id, household_id, created_by, visibility, display_name, birthday_muted) VALUES ('n3', 'h1', 'u1', 'shared', 'N', 1)`
				)
			).toThrow(refused('contact_birthday_muted'));
			run(
				`UPDATE contact SET birth_date = '--04-05', birth_date_precision = 'month_day' WHERE id = 'p-none'`
			);
			run(`UPDATE contact SET birthday_muted = 1 WHERE id = 'p-none'`);
			expect(() => run(`UPDATE contact SET birth_date = NULL WHERE id = 'p-none'`)).toThrow(
				refused('contact_birthday_muted')
			);
		});
	});
});

describe('withoutBirthday', () => {
	it('drops a folded BDAY line and keeps a grouped one', () => {
		expect(
			withoutBirthday('BEGIN:VCARD\r\nBDAY;VALUE=date:1984\r\n -03-12\r\nitem1.BDAY:1\r\nEND:VCARD')
		).toBe('BEGIN:VCARD\r\nitem1.BDAY:1\r\nEND:VCARD');
	});
});
