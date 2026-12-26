import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { Database } from 'bun:sqlite';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { migrate } from './migrate';
import {
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	readdirSync,
	rmSync,
	utimesSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runWithFileSizeLimit } from '../testing/file-size-limit';
import { guardMigrations } from './pre-migration-backup';

// Copied to `backups/pre-<version>.db`, the newest three kept, and a newer image's database stops the start (docs/dev/07 §7.10).

const MIGRATIONS = './drizzle';

interface Journal {
	entries: { tag: string; when: number }[];
}

let dir: string;
let sqlite: Database;

function migrationsWithout(last: number): string {
	const folder = join(dir, `migrations-${last}`);
	cpSync(MIGRATIONS, folder, { recursive: true });
	const journalPath = join(folder, 'meta', '_journal.json');
	const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as Journal;
	journal.entries = journal.entries.slice(0, journal.entries.length - last);
	writeFileSync(journalPath, JSON.stringify(journal));
	return folder;
}

function guard(migrationsFolder = MIGRATIONS, version = '9.9.9') {
	return guardMigrations(sqlite, { migrationsFolder, backupDir: join(dir, 'backups'), version });
}

function backups(): string[] {
	return existsSync(join(dir, 'backups')) ? readdirSync(join(dir, 'backups')).sort() : [];
}

function appliedCount(database: Database): number {
	return database.query<{ n: number }, []>('SELECT count(*) AS n FROM __drizzle_migrations').get()!
		.n;
}

function appliedInBackup(name: string): number {
	const copy = new Database(join(dir, 'backups', name), { readonly: true });
	try {
		return appliedCount(copy);
	} finally {
		copy.close();
	}
}

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'stella-guard-'));
	sqlite = new Database(join(dir, 'stella.db'), { create: true });
});

afterEach(() => {
	sqlite.close();
	rmSync(dir, { recursive: true, force: true });
});

describe('guardMigrations', () => {
	it('takes no backup of a fresh database', () => {
		expect(guard()).toEqual({ kind: 'fresh' });
		expect(backups()).toEqual([]);
	});

	it('takes no backup when nothing is pending', () => {
		migrate(drizzle(sqlite), { migrationsFolder: MIGRATIONS });
		expect(guard()).toEqual({ kind: 'current' });
		expect(backups()).toEqual([]);
	});

	it('copies the database as it was before pending migrations run', () => {
		migrate(drizzle(sqlite), { migrationsFolder: migrationsWithout(1) });
		const before = sqlite.query('SELECT count(*) AS n FROM __drizzle_migrations').get() as {
			n: number;
		};

		expect(guard()).toEqual({ kind: 'pending', count: 1 });

		expect(backups()).toEqual(['pre-9.9.9.db']);
		const copy = new Database(join(dir, 'backups', 'pre-9.9.9.db'), { readonly: true });
		expect(copy.query('SELECT count(*) AS n FROM __drizzle_migrations').get()).toEqual(before);
		copy.close();
	});

	it('keeps the first backup of a version when a failed start is retried', () => {
		migrate(drizzle(sqlite), { migrationsFolder: migrationsWithout(2) });
		guard();
		const first = readFileSync(join(dir, 'backups', 'pre-9.9.9.db'));
		migrate(drizzle(sqlite), { migrationsFolder: migrationsWithout(1) });

		guard();

		expect(readFileSync(join(dir, 'backups', 'pre-9.9.9.db'))).toEqual(first);
	});

	it('copies again after a first attempt that was cut off', () => {
		const older = migrationsWithout(1);
		migrate(drizzle(sqlite), { migrationsFolder: older });
		const applied = appliedCount(sqlite);

		const first = runWithFileSizeLimit(`
			import { Database } from 'bun:sqlite';
			import { guardMigrations } from ${JSON.stringify(join(import.meta.dir, 'pre-migration-backup.ts'))};
			try {
				guardMigrations(new Database(${JSON.stringify(join(dir, 'stella.db'))}), {
					migrationsFolder: ${JSON.stringify(MIGRATIONS)},
					backupDir: ${JSON.stringify(join(dir, 'backups'))},
					version: '9.9.9'
				});
			} catch (err) {
				console.log(err.message);
			}
		`);
		expect(first).toEqual({ exitCode: 0, output: 'disk I/O error' });
		expect(backups()).not.toContain('pre-9.9.9.db');

		expect(guard()).toEqual({ kind: 'pending', count: 1 });

		expect(backups()).toEqual(['pre-9.9.9.db']);
		expect(appliedInBackup('pre-9.9.9.db')).toBe(applied);
	});

	it('replaces what a start killed during the copy left behind', () => {
		migrate(drizzle(sqlite), { migrationsFolder: migrationsWithout(1) });
		mkdirSync(join(dir, 'backups'));
		writeFileSync(join(dir, 'backups', 'pre-9.9.9.db.partial'), 'cut off');

		guard();

		expect(backups()).toEqual(['pre-9.9.9.db']);
		expect(appliedInBackup('pre-9.9.9.db')).toBe(appliedCount(sqlite));
	});

	it('keeps only the newest three of its own backups', () => {
		mkdirSync(join(dir, 'backups'));
		for (const [i, name] of ['pre-0.1.0.db', 'pre-0.1.1.db', 'pre-0.1.2.db'].entries()) {
			writeFileSync(join(dir, 'backups', name), '');
			utimesSync(join(dir, 'backups', name), i + 1, i + 1);
		}
		writeFileSync(join(dir, 'backups', 'family.tar.gz'), '');
		migrate(drizzle(sqlite), { migrationsFolder: migrationsWithout(1) });

		guard();

		expect(backups()).toEqual(['family.tar.gz', 'pre-0.1.1.db', 'pre-0.1.2.db', 'pre-9.9.9.db']);
	});

	it('stops the start on a database a newer image migrated', () => {
		migrate(drizzle(sqlite), { migrationsFolder: MIGRATIONS });

		expect(() => guard(migrationsWithout(2))).toThrow(/newer Stella/);
		expect(backups()).toEqual([]);
	});
});
