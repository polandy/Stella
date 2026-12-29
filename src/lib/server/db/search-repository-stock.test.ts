import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { Viewer } from '../access/visibility';
import { toFtsQuery } from '../domain/search/query';
import * as schema from './schema';
import { ensureSearchIndex } from './search-index';
import { createDrizzleSearchRepository } from './search-repository';
import { testDb } from '../testing/test-db';

// The stock by title, note and description (docs/dev/02 §2.25.17): another household's never, a private item only for its author, a box of surprises never for the member they are kept from.

const H = 'household-1';
const ANDY = 'user-andy';
const JULIA = 'user-julia';
const andy: Viewer = { id: ANDY, householdId: H };
const julia: Viewer = { id: JULIA, householdId: H };
const foreign: Viewer = { id: 'user-x', householdId: 'household-2' };

let db: BunSQLiteDatabase<typeof schema>;
let repo: ReturnType<typeof createDrizzleSearchRepository>;

const found = async (viewer: Viewer, query: string) =>
	(await repo.searchStock(viewer, toFtsQuery(query), 20)).map((h) => [h.stockItemId, h.free]);

const item = (id: string, over: Partial<typeof schema.giftStockItem.$inferInsert> = {}) => ({
	id,
	householdId: H,
	createdBy: ANDY,
	title: 'Kite',
	count: 2,
	...over
});

beforeEach(() => {
	const { sqlite, db: fresh } = testDb();
	db = fresh;
	ensureSearchIndex(sqlite);
	db.insert(schema.household)
		.values([
			{ id: H, name: 'H' },
			{ id: 'household-2', name: 'Other' }
		])
		.run();
	db.insert(schema.user)
		.values([
			{ id: ANDY, householdId: H, email: 'a@x.test', name: 'Andy' },
			{ id: JULIA, householdId: H, email: 'j@x.test', name: 'Julia' },
			{ id: 'user-x', householdId: 'household-2', email: 'x@x.test', name: 'X' }
		])
		.run();
	db.insert(schema.contact)
		.values([
			{ id: 'c-julia', householdId: H, createdBy: ANDY, displayName: 'Julia' },
			{ id: 'c-mia', householdId: H, createdBy: ANDY, displayName: 'Mia' }
		])
		.run();
	db.update(schema.user).set({ selfContactId: 'c-julia' }).where(eq(schema.user.id, JULIA)).run();
	repo = createDrizzleSearchRepository(db);
});

describe('searchStock', () => {
	it('finds an item by its title or its note, with what is free', async () => {
		db.insert(schema.giftStockItem)
			.values([
				item('st-title', { title: 'Red kite' }),
				item('st-note', { title: 'Box', note: 'a kite inside' })
			])
			.run();
		expect((await found(andy, 'kite')).sort()).toEqual([
			['st-note', 2],
			['st-title', 2]
		]);
		expect(await found(andy, 'puzzle')).toEqual([]);
	});

	it('finds an item by a word only its description holds, until that is emptied', async () => {
		db.insert(schema.giftStockItem)
			.values(item('st-1', { description: 'a cooperative game' }))
			.run();
		expect(await found(andy, 'cooperative')).toEqual([['st-1', 2]]);
		db.update(schema.giftStockItem)
			.set({ description: null })
			.where(eq(schema.giftStockItem.id, 'st-1'))
			.run();
		expect(await found(andy, 'cooperative')).toEqual([]);
		expect(await found(andy, 'kite')).toEqual([['st-1', 2]]);
	});

	it('never finds a hidden item by a word of its description', async () => {
		db.insert(schema.giftStockItem)
			.values([
				item('st-private', { visibility: 'private', description: 'cooperative' }),
				item('st-surprise', { count: 1, description: 'cooperative' })
			])
			.run();
		db.insert(schema.gift)
			.values({
				id: 'g-1',
				contactId: 'c-julia',
				createdBy: ANDY,
				state: 'bought',
				title: 'Kite',
				hiddenFromRecipient: 1,
				stockItemId: 'st-surprise'
			})
			.run();
		expect(await found(julia, 'cooperative')).toEqual([]);
		expect(await found(foreign, 'cooperative')).toEqual([]);
		expect((await found(andy, 'cooperative')).map(([id]) => id).sort()).toEqual([
			'st-private',
			'st-surprise'
		]);
	});

	it("never finds another household's item", async () => {
		db.insert(schema.giftStockItem).values(item('st-1')).run();
		expect(await found(foreign, 'kite')).toEqual([]);
	});

	it('finds a private item for its author only', async () => {
		db.insert(schema.giftStockItem)
			.values(item('st-1', { visibility: 'private' }))
			.run();
		expect(await found(julia, 'kite')).toEqual([]);
		expect(await found(andy, 'kite')).toEqual([['st-1', 2]]);
	});

	it('counts what is handed out, and lists what is used up last', async () => {
		db.insert(schema.giftStockItem)
			.values([
				item('st-used', { count: 1, createdAt: 1 }),
				item('st-free', { count: 1, createdAt: 2 })
			])
			.run();
		db.insert(schema.gift)
			.values({
				id: 'g-1',
				contactId: 'c-mia',
				createdBy: ANDY,
				state: 'bought',
				title: 'Kite',
				stockItemId: 'st-used'
			})
			.run();
		expect(await found(andy, 'kite')).toEqual([
			['st-free', 1],
			['st-used', 0]
		]);
	});

	it('never finds a box of surprises for the member they are kept from', async () => {
		db.insert(schema.giftStockItem)
			.values(item('st-1', { count: 1 }))
			.run();
		db.insert(schema.gift)
			.values({
				id: 'g-1',
				contactId: 'c-julia',
				createdBy: ANDY,
				state: 'bought',
				title: 'Kite',
				hiddenFromRecipient: 1,
				stockItemId: 'st-1'
			})
			.run();
		expect(await found(julia, 'kite')).toEqual([]);
		expect(await found(andy, 'kite')).toEqual([['st-1', 0]]);
	});

	it('drops an item from the index once removed, and finds it by a new title once renamed', async () => {
		db.insert(schema.giftStockItem)
			.values([item('st-1'), item('st-2')])
			.run();
		db.update(schema.giftStockItem)
			.set({ title: 'Puzzle' })
			.where(eq(schema.giftStockItem.id, 'st-1'))
			.run();
		db.delete(schema.giftStockItem).where(eq(schema.giftStockItem.id, 'st-2')).run();
		expect(await found(andy, 'kite')).toEqual([]);
		expect(await found(andy, 'puzzle')).toEqual([['st-1', 2]]);
	});
});
