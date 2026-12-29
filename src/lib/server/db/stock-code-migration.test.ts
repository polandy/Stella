import { describe, expect, it } from 'bun:test';
import { Database } from 'bun:sqlite';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { migrate } from './migrate';
import * as schema from './schema';
import { ensureSearchIndex } from './search-index';
import { withMigrationsBefore } from '../testing/migrations-before';

// The stock gains a code and a description (docs/dev/03 §3.4): the boxes already there stay as they were, both new fields empty.

const MIGRATIONS = './drizzle';
const TAG = '0061_stock_code_description';

describe(TAG, () => {
	it('keeps every stock item, with no code and no description', () => {
		const sqlite = new Database(':memory:');
		sqlite.exec('PRAGMA foreign_keys = ON;');
		const db = drizzle(sqlite, { schema });
		withMigrationsBefore(TAG, (migrationsFolder) => migrate(db, { migrationsFolder }));
		sqlite.exec(`
			INSERT INTO household (id, name) VALUES ('h1', 'H');
			INSERT INTO user (id, household_id, email, name) VALUES ('u1', 'h1', 'u1@x.test', 'U');
			INSERT INTO gift_stock_item (id, household_id, created_by, title, note, count, created_at, updated_at)
			VALUES ('st-1', 'h1', 'u1', 'Kite', 'red', 2, 5, 6);
		`);
		const old = sqlite.query('SELECT * FROM gift_stock_item').get() as Record<string, unknown>;

		migrate(db, { migrationsFolder: MIGRATIONS });
		ensureSearchIndex(sqlite);

		expect(sqlite.query('SELECT * FROM gift_stock_item').all()).toEqual([
			{ ...old, ean: null, description: null }
		]);
		expect(sqlite.query('SELECT content FROM gift_stock_fts').all()).toEqual([
			{ content: 'Kite red ' }
		]);
	});
});
