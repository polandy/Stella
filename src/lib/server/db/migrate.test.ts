import { afterEach, describe, expect, it } from 'bun:test';
import { Database } from 'bun:sqlite';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { migrate as drizzleMigrate } from 'drizzle-orm/bun-sqlite/migrator';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { moveBirthdayRowsOnce } from './birthday-move';
import { migrate } from './migrate';

// Some SQLite builds (the one macOS ships) start with `legacy_alter_table` on, others with it off; each test sets it, so both are covered on every machine.

const migrationsFolder = './drizzle';

const folders: string[] = [];
afterEach(() => {
	for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function databasePath(): string {
	const folder = mkdtempSync(join(tmpdir(), 'stella-migrate-'));
	folders.push(folder);
	return join(folder, 'stella.db');
}

function connection(legacyAlterTable: 'ON' | 'OFF', path = ':memory:'): Database {
	const sqlite = new Database(path);
	sqlite.exec('PRAGMA foreign_keys = ON;');
	sqlite.exec(`PRAGMA legacy_alter_table = ${legacyAlterTable};`);
	return sqlite;
}

const schemaOf = (sqlite: Database) =>
	sqlite.query('SELECT type, name, tbl_name, sql FROM sqlite_master ORDER BY type, name').all();

const appliedIn = (sqlite: Database) =>
	sqlite.query('SELECT hash, created_at FROM __drizzle_migrations ORDER BY created_at').all();

/** A database as every release before `migrate.ts` left it: Drizzle's migrator alone. */
function migratedBefore(path?: string): Database {
	const sqlite = connection('OFF', path);
	drizzleMigrate(drizzle(sqlite), { migrationsFolder });
	return sqlite;
}

const BIRTHDAY_TRIGGERS = [
	'contact_birthday_muted_insert',
	'contact_birthday_muted_update',
	'important_date_kind_insert',
	'important_date_kind_update'
];

const triggersOf = (sqlite: Database) =>
	sqlite.query(`SELECT name, sql FROM sqlite_master WHERE type = 'trigger' ORDER BY name`).all();

describe('migrate', () => {
	it('gives the same schema and records on a SQLite with legacy_alter_table on as Drizzle does with it off', () => {
		const before = migratedBefore();
		moveBirthdayRowsOnce(drizzle(before));
		const sqlite = connection('ON');

		migrate(drizzle(sqlite), { migrationsFolder });

		expect(schemaOf(sqlite)).toEqual(schemaOf(before));
		expect(appliedIn(sqlite)).toEqual(appliedIn(before));
	});

	it('names the renamed table in the CHECK of the rebuilt relationship table', () => {
		const sqlite = connection('ON');

		migrate(drizzle(sqlite), { migrationsFolder });

		const table = sqlite
			.query<{ sql: string }, []>(`SELECT sql FROM sqlite_master WHERE name = 'relationship'`)
			.get();
		expect(table?.sql).toContain(
			'CONSTRAINT "relationship_not_to_self" CHECK("relationship"."from_contact_id" <> "relationship"."to_contact_id")'
		);
	});

	it('runs nothing again on a database an earlier release migrated', () => {
		const path = databasePath();
		const before = migratedBefore(path);
		before.query(`INSERT INTO household (id, name) VALUES ('h', 'H')`).run();
		const schema = schemaOf(before);
		const applied = appliedIn(before);
		before.close();

		const sqlite = connection('ON', path);
		migrate(drizzle(sqlite), { migrationsFolder });

		expect(applied).not.toEqual([]);
		expect(appliedIn(sqlite)).toEqual(applied);
		// Only the triggers of the TypeScript step are new (ADR-152).
		const added = schemaOf(sqlite).filter(
			(row) => !schema.some((old) => JSON.stringify(old) === JSON.stringify(row))
		);
		expect(added.map((row) => (row as { name: string }).name)).toEqual(BIRTHDAY_TRIGGERS);
		expect(schemaOf(sqlite).length).toBe(schema.length + BIRTHDAY_TRIGGERS.length);
		expect(sqlite.query('SELECT id, name FROM household').all()).toEqual([{ id: 'h', name: 'H' }]);
		sqlite.close();
	});

	it('gives a new, empty database the same triggers as one whose birthday rows it moved', () => {
		const empty = connection('OFF');
		migrate(drizzle(empty), { migrationsFolder });
		const moved = migratedBefore();
		moved.query(`INSERT INTO household (id, name) VALUES ('h', 'H')`).run();
		moved
			.query(`INSERT INTO user (id, household_id, email, name) VALUES ('u', 'h', 'u@x.test', 'U')`)
			.run();
		moved
			.query(
				`INSERT INTO contact (id, household_id, created_by, visibility, display_name, created_at, updated_at)
				 VALUES ('c', 'h', 'u', 'shared', 'Ada Fenwick', 1, 1)`
			)
			.run();
		moved
			.query(
				`INSERT INTO important_date (id, contact_id, kind, date) VALUES ('d', 'c', 'birthday', '--04-05')`
			)
			.run();

		migrate(drizzle(moved), { migrationsFolder });

		expect(triggersOf(empty).map((row) => (row as { name: string }).name)).toEqual(
			expect.arrayContaining(BIRTHDAY_TRIGGERS)
		);
		expect(triggersOf(moved)).toEqual(triggersOf(empty));
		expect(moved.query(`SELECT birth_date AS day FROM contact`).get()).toEqual({ day: '--04-05' });
	});

	it('finishes the move at the next start when a stop came between the migrator and the step', () => {
		const path = databasePath();
		const stopped = migratedBefore(path);
		stopped.query(`INSERT INTO household (id, name) VALUES ('h', 'H')`).run();
		stopped
			.query(`INSERT INTO user (id, household_id, email, name) VALUES ('u', 'h', 'u@x.test', 'U')`)
			.run();
		stopped
			.query(
				`INSERT INTO contact (id, household_id, created_by, visibility, display_name, created_at, updated_at)
				 VALUES ('c', 'h', 'u', 'shared', 'Ada Fenwick', 1, 1)`
			)
			.run();
		stopped
			.query(
				`INSERT INTO important_date (id, contact_id, kind, date, remind) VALUES ('d', 'c', 'birthday', '1984-03-12', 0)`
			)
			.run();
		stopped.close();

		const sqlite = connection('OFF', path);
		migrate(drizzle(sqlite), { migrationsFolder });

		expect(
			sqlite.query(`SELECT birth_date AS day, birthday_muted AS muted FROM contact`).get()
		).toEqual({ day: '1984-03-12', muted: 1 });
		expect(sqlite.query(`SELECT count(*) AS n FROM important_date`).get()).toEqual({ n: 0 });
		sqlite.close();
	});
});
