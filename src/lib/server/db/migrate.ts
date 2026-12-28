import { migrate as applyMigrations } from 'drizzle-orm/bun-sqlite/migrator';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { moveBirthdayRowsOnce } from './birthday-move';

/**
 * Drizzle's migrator, for the app and the tests alike. The SQLite that macOS ships starts with
 * `legacy_alter_table` on: a rename then leaves the old table name inside a CHECK, and migration
 * 0027 is refused. Off is SQLite's own default, so it changes nothing on any other build.
 * Afterwards the birthday rows are moved into the profile (migration 0060, ADR-152).
 */
export function migrate<TSchema extends Record<string, unknown>>(
	db: BunSQLiteDatabase<TSchema>,
	config: { migrationsFolder: string; now?: number }
): void {
	db.run('PRAGMA legacy_alter_table = OFF');
	applyMigrations(db, config);
	moveBirthdayRowsOnce(db, config.now);
}
