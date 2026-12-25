import { describe, expect, it } from 'bun:test';
import { Database } from 'bun:sqlite';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { migrate as drizzleMigrate } from 'drizzle-orm/bun-sqlite/migrator';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate } from './migrate';

// Some SQLite builds (the one macOS ships) start with `legacy_alter_table` on, others with it off; each test sets it, so both are covered on every machine.

const migrationsFolder = './drizzle';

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

describe('migrate', () => {
	it('gives the same schema and records on a SQLite with legacy_alter_table on as Drizzle does with it off', () => {
		const before = migratedBefore();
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
		const path = join(mkdtempSync(join(tmpdir(), 'stella-migrate-')), 'stella.db');
		const before = migratedBefore(path);
		before.query(`INSERT INTO household (id, name) VALUES ('h', 'H')`).run();
		const schema = schemaOf(before);
		const applied = appliedIn(before);
		before.close();

		const sqlite = connection('ON', path);
		migrate(drizzle(sqlite), { migrationsFolder });

		expect(applied).not.toEqual([]);
		expect(appliedIn(sqlite)).toEqual(applied);
		expect(schemaOf(sqlite)).toEqual(schema);
		expect(sqlite.query('SELECT id, name FROM household').all()).toEqual([{ id: 'h', name: 'H' }]);
		sqlite.close();
	});
});
