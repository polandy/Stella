import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const MIGRATIONS = './drizzle';

interface Journal {
	entries: { tag: string }[];
}

// Synchronous only: the folder is gone as soon as `use` returns or throws.
export function withMigrationsBefore<T>(tag: string, use: (migrationsFolder: string) => T): T {
	const journal = JSON.parse(
		readFileSync(join(MIGRATIONS, 'meta', '_journal.json'), 'utf8')
	) as Journal; // cast: drizzle-kit writes the journal in this shape
	const at = journal.entries.findIndex((entry) => entry.tag === tag);
	if (at < 0) throw new Error(`no migration ${tag}`);
	const folder = mkdtempSync(join(tmpdir(), 'stella-migrations-'));
	try {
		cpSync(MIGRATIONS, folder, { recursive: true });
		const entries = journal.entries.slice(0, at);
		writeFileSync(join(folder, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries }));
		return use(folder);
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
}
