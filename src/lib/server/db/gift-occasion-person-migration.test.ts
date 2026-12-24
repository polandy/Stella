import { beforeEach, describe, expect, it } from 'bun:test';
import { Database } from 'bun:sqlite';
import { drizzle, type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate } from './migrate';
import * as schema from './schema';

// The migration only adds the Christmas list (docs/dev/03 §gift_occasion_person); what was there stays.

const MIGRATIONS = './drizzle';
const TAG = '0056_gift_occasion_person';
const H = 'household-1';
const U = 'user-1';
const C = 'contact-1';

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

const entry = (occasion: string, onList: number) =>
	sqlite
		.query(
			`INSERT INTO gift_occasion_person (household_id, occasion, contact_id, on_list, updated_at)
			 VALUES (?, ?, ?, ?, 1)`
		)
		.run(H, occasion, C, onList);

const gifts = () => sqlite.query(`SELECT * FROM gift`).all();

beforeEach(() => {
	sqlite = new Database(':memory:');
	sqlite.exec('PRAGMA foreign_keys = ON;');
	db = drizzle(sqlite, { schema });
	migrate(db, { migrationsFolder: migrationsBefore(TAG) });
	sqlite.query(`INSERT INTO household (id, name) VALUES (?, 'H')`).run(H);
	sqlite
		.query(`INSERT INTO user (id, household_id, email, name) VALUES (?, ?, 'u@x.test', 'U')`)
		.run(U, H);
	sqlite
		.query(
			`INSERT INTO contact (id, household_id, created_by, visibility, display_name) VALUES (?, ?, ?, 'shared', 'Anna')`
		)
		.run(C, H, U);
	sqlite
		.query(
			`INSERT INTO gift (id, contact_id, created_by, state, title) VALUES ('g1', ?, ?, 'idea', 'Teapot')`
		)
		.run(C, U);
});

describe(TAG, () => {
	it('the migration adds the table and leaves existing gifts untouched', () => {
		const before = gifts();

		migrate(db, { migrationsFolder: MIGRATIONS });

		expect(gifts()).toEqual(before);
		entry('christmas', 1);
		expect(sqlite.query(`SELECT on_list FROM gift_occasion_person`).all()).toEqual([
			{ on_list: 1 }
		]);
	});

	it('an entry for an unknown occasion is refused by the table', () => {
		migrate(db, { migrationsFolder: MIGRATIONS });

		expect(() => entry('easter', 1)).toThrow(
			'CHECK constraint failed: gift_occasion_person_occasion'
		);
	});

	it('on_list other than 0 or 1 is refused', () => {
		migrate(db, { migrationsFolder: MIGRATIONS });

		expect(() => entry('christmas', 2)).toThrow(
			'CHECK constraint failed: gift_occasion_person_on_list'
		);
		expect(() => entry('christmas', -1)).toThrow(
			'CHECK constraint failed: gift_occasion_person_on_list'
		);
	});
});
