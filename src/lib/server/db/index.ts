import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { APP_VERSION } from '../../version';
import { getConfig } from '../config';
import * as schema from './schema';
import { seedDemoData } from './demo-seed';
import { ensureSearchIndex } from './search-index';
import { readEntryTagsOnce } from './entry-tags';
import { ulidGenerator } from '../id';
import { seedRelationshipTypes } from './seed';
import { guardMigrations } from './pre-migration-backup';

// Lazy: `bun:sqlite` exists only under Bun and would fail SvelteKit's Node build analysis; `createRequire` because Vite's SSR leaves a bare `require` undefined, and `getDb` stays synchronous for its callers.
const requireAtRuntime = createRequire(import.meta.url);

let instance: BunSQLiteDatabase<typeof schema> | null = null;
let sqliteInstance: import('bun:sqlite').Database | null = null;

export function getDb(): BunSQLiteDatabase<typeof schema> {
	if (instance) return instance;

	const { Database } = requireAtRuntime('bun:sqlite') as typeof import('bun:sqlite');
	const { drizzle } = requireAtRuntime(
		'drizzle-orm/bun-sqlite'
	) as typeof import('drizzle-orm/bun-sqlite');
	const { migrate } = requireAtRuntime(
		'drizzle-orm/bun-sqlite/migrator'
	) as typeof import('drizzle-orm/bun-sqlite/migrator');

	const config = getConfig();
	mkdirSync(dirname(config.databasePath), { recursive: true });

	const sqlite = new Database(config.databasePath, { create: true });
	// WAL for concurrent reads, enforced FKs, a patient busy timeout.
	sqlite.exec('PRAGMA journal_mode = WAL;');
	sqlite.exec('PRAGMA foreign_keys = ON;');
	sqlite.exec('PRAGMA busy_timeout = 5000;');
	sqlite.exec('PRAGMA synchronous = NORMAL;');
	// Sorts and groupings that no index serves stay in memory instead of a temp file.
	sqlite.exec('PRAGMA temp_store = MEMORY;');

	// Before the handle is kept, so a refused start leaves nothing a later call could use.
	const migrationsFolder = './drizzle';
	if (config.databasePath !== ':memory:') {
		guardMigrations(sqlite, {
			migrationsFolder,
			backupDir: join(dirname(config.databasePath), 'backups'),
			version: APP_VERSION
		});
	}

	sqliteInstance = sqlite;
	instance = drizzle(sqlite, { schema });

	// Forward-only; `drizzle/` ships with the app and resolves against the working directory.
	migrate(instance, { migrationsFolder });
	seedRelationshipTypes(instance);
	// `0x10002` is SQLite's advice for a long-lived connection: analyse what has no statistics yet, and keep each run short.
	sqlite.exec('PRAGMA optimize = 0x10002;');
	// Before the demo seed, so seeded contacts and notes are indexed.
	ensureSearchIndex(sqlite);
	if (config.seedDemo) {
		seedDemoData(instance);
	}
	// After the seed, so a fresh demo household's entries are read with everything else.
	readEntryTagsOnce(instance, ulidGenerator);

	return instance;
}

/** The raw `bun:sqlite` handle, for statements built from a table list such as the export archive; prefer `getDb()` everywhere else. */
export function getSqlite(): import('bun:sqlite').Database {
	getDb();
	return sqliteInstance!;
}

export { schema };
