import { migrate as applyMigrations } from 'drizzle-orm/bun-sqlite/migrator';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';

/**
 * Drizzle's migrator, for the app and the tests alike. The SQLite that macOS ships starts with
 * `legacy_alter_table` on: a rename then leaves the old table name inside a CHECK, and migration
 * 0027 is refused. Off is SQLite's own default, so it changes nothing on any other build.
 */
export function migrate<TSchema extends Record<string, unknown>>(
	db: BunSQLiteDatabase<TSchema>,
	config: { migrationsFolder: string }
): void {
	db.run('PRAGMA legacy_alter_table = OFF');
	applyMigrations(db, config);
}
