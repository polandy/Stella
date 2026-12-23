import { migrate as applyMigrations } from 'drizzle-orm/bun-sqlite/migrator';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';

/** Drizzle's migrator, for the app and the tests alike. */
export function migrate<TSchema extends Record<string, unknown>>(
	db: BunSQLiteDatabase<TSchema>,
	config: { migrationsFolder: string }
): void {
	applyMigrations(db, config);
}
