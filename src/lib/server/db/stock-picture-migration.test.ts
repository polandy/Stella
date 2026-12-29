import { describe, expect, it } from 'bun:test';
import { Database } from 'bun:sqlite';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate } from './migrate';
import * as schema from './schema';
import { createDrizzlePhotoFileReads } from './photo-file-reads';

// A photo may belong to a stock item (docs/dev/03 §photo): every photo already there stays as it was, and is served as before.

const MIGRATIONS = './drizzle';
const TAG = '0062_';

interface Journal {
	entries: { tag: string }[];
}

function migrationsBefore(tag: string): string {
	const folder = mkdtempSync(join(tmpdir(), 'stella-migrations-'));
	cpSync(MIGRATIONS, folder, { recursive: true });
	const journalPath = join(folder, 'meta', '_journal.json');
	const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as Journal;
	const at = journal.entries.findIndex((entry) => entry.tag.startsWith(tag));
	if (at < 0) throw new Error(`no migration ${tag}`);
	journal.entries = journal.entries.slice(0, at);
	writeFileSync(journalPath, JSON.stringify(journal));
	return folder;
}

describe(TAG, () => {
	it('keeps every photo row and serves it to whom it was served', async () => {
		const sqlite = new Database(':memory:');
		sqlite.exec('PRAGMA foreign_keys = ON;');
		const db = drizzle(sqlite, { schema });
		const before = migrationsBefore(TAG);
		migrate(db, { migrationsFolder: before });
		rmSync(before, { recursive: true });
		sqlite.exec(`
			INSERT INTO household (id, name) VALUES ('h1', 'H');
			INSERT INTO user (id, household_id, email, name)
			VALUES ('u1', 'h1', 'u1@x.test', 'U'), ('u2', 'h1', 'u2@x.test', 'V');
			INSERT INTO contact (id, household_id, created_by, display_name) VALUES ('lea', 'h1', 'u1', 'Lea');
			INSERT INTO circle (id, household_id, created_by, name) VALUES ('k1', 'h1', 'u1', 'Choir');
			INSERT INTO photo (id, household_id, contact_id, circle_id, created_by, visibility,
				file_path, thumb_path, view_path, mime, taken_at, created_at)
			VALUES
				('p1', 'h1', 'lea', NULL, 'u1', 'shared', 'p1.jpg', 'p1_t.jpg', NULL, 'image/jpeg', '2020-05-01T10:00:00', 1),
				('p2', 'h1', 'lea', NULL, 'u1', 'private', 'p2.jpg', 'p2_t.jpg', NULL, 'image/png', NULL, 2),
				('k', 'h1', NULL, 'k1', 'u1', 'shared', 'k.jpg', 'k_t.jpg', 'k_v.jpg', 'image/jpeg', NULL, 3);
		`);
		const all = () => sqlite.query('SELECT * FROM photo ORDER BY id').all() as object[];
		const old = all();
		expect(old).toHaveLength(3);

		migrate(db, { migrationsFolder: MIGRATIONS });

		expect(all()).toEqual(old.map((row) => ({ ...row, gift_stock_item_id: null })));
		const files = createDrizzlePhotoFileReads(db);
		const served = (user: string, id: string, variant: 'full' | 'view' | 'thumb') =>
			files.getVisiblePhotoFile({ id: user, householdId: 'h1' }, id, variant);
		expect(await served('u2', 'p1', 'full')).toEqual({ path: 'p1.jpg', mime: 'image/jpeg' });
		expect(await served('u2', 'p1', 'thumb')).toEqual({ path: 'p1_t.jpg', mime: 'image/jpeg' });
		expect(await served('u1', 'p2', 'view')).toEqual({ path: 'p2.jpg', mime: 'image/png' });
		expect(await served('u2', 'p2', 'full')).toBeNull();
		expect(await served('u2', 'k', 'view')).toEqual({ path: 'k_v.jpg', mime: 'image/jpeg' });
	});
});
