import { beforeEach, describe, expect, it } from 'bun:test';
import { Database } from 'bun:sqlite';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import * as schema from './schema';

// A stock item keeps the visibility row rule (docs/dev/03 Row rules), like every other table with one.

const H = 'household-1';
const U = 'user-1';
const RULE = /CHECK constraint failed: gift_stock_item_visibility/;

let sqlite: Database;

const stockItem = (id: string, visibility: string) =>
	sqlite
		.query(
			`INSERT INTO gift_stock_item (id, household_id, created_by, visibility, title, count)
			 VALUES (?, ?, ?, ?, 'Puzzle', 2)`
		)
		.run(id, H, U, visibility);

const visibilityOf = (id: string) =>
	sqlite.query(`SELECT visibility FROM gift_stock_item WHERE id = ?`).get(id);

beforeEach(() => {
	sqlite = new Database(':memory:');
	sqlite.exec('PRAGMA foreign_keys = ON;');
	migrate(drizzle(sqlite, { schema }), { migrationsFolder: './drizzle' });
	sqlite.query(`INSERT INTO household (id, name) VALUES (?, 'H')`).run(H);
	sqlite
		.query(`INSERT INTO user (id, household_id, email, name) VALUES (?, ?, 'u@x.test', 'U')`)
		.run(U, H);
});

describe('gift_stock_item visibility rule', () => {
	it('stores the two known visibilities', () => {
		stockItem('s-shared', 'shared');
		stockItem('s-private', 'private');

		expect(visibilityOf('s-shared')).toEqual({ visibility: 'shared' });
		expect(visibilityOf('s-private')).toEqual({ visibility: 'private' });
	});

	it('refuses a visibility nobody knows on insert and stores nothing', () => {
		expect(() => stockItem('s-bad', 'household')).toThrow(RULE);
		expect(visibilityOf('s-bad')).toBeNull();
	});

	it('refuses an update to an unknown visibility and keeps the row as it was', () => {
		stockItem('s-1', 'shared');

		expect(() =>
			sqlite.query(`UPDATE gift_stock_item SET visibility = 'everyone' WHERE id = 's-1'`).run()
		).toThrow(RULE);
		expect(visibilityOf('s-1')).toEqual({ visibility: 'shared' });

		sqlite.query(`UPDATE gift_stock_item SET visibility = 'private' WHERE id = 's-1'`).run();
		expect(visibilityOf('s-1')).toEqual({ visibility: 'private' });
	});
});
