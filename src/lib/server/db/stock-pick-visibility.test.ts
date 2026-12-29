import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { stockPick } from '../../gifts/stock-pick';
import type { Viewer } from '../access/visibility';
import { listStock } from '../domain/gifts/stock';
import { testDb } from '../testing/test-db';
import * as schema from './schema';
import { createDrizzleStockRepository } from './stock-repository';

// What the picker and the quiet line count for each member (docs/dev/02 §2.25.17): a present kept from them, or private to another, shows in no number, list or held name.

const H = 'h1';
const TODAY = '2026-12-21';
const andy: Viewer = { id: 'u-andy', householdId: H };
const julia: Viewer = { id: 'u-julia', householdId: H };
const foreign: Viewer = { id: 'u-x', householdId: 'h2' };

let db: BunSQLiteDatabase<typeof schema>;

function addItem(id: string, over: Partial<typeof schema.giftStockItem.$inferInsert> = {}) {
	db.insert(schema.giftStockItem)
		.values({
			id,
			householdId: H,
			createdBy: andy.id,
			visibility: 'shared',
			title: id,
			count: 1,
			createdAt: 1,
			updatedAt: 1,
			...over
		})
		.run();
}

function piece(
	stockItemId: string,
	contactId: string,
	over: Partial<typeof schema.gift.$inferInsert> = {}
) {
	db.insert(schema.gift)
		.values({
			id: `${stockItemId}-${contactId}`,
			contactId,
			createdBy: andy.id,
			state: 'bought',
			title: stockItemId,
			stockItemId,
			...over
		})
		.run();
}

/** The picker on a person's card as a member reads it, `own` where the card is theirs. */
async function pickFor(viewer: Viewer, personId: string, own = false) {
	const items = await listStock({ stock: createDrizzleStockRepository(db) }, viewer);
	return stockPick(items, { id: personId, recordedBirth: null, own, gone: false }, [], TODAY)!;
}

const offered = async (viewer: Viewer, personId: string) => {
	const found = await pickFor(viewer, personId);
	return {
		ids: [...found.fitting, ...found.others].map((one) => one.id).sort(),
		held: found.held,
		count: found.count,
		line: found.line !== null,
		empty: found.empty
	};
};

beforeEach(() => {
	db = testDb().db;
	db.insert(schema.household)
		.values([
			{ id: H, name: 'H' },
			{ id: 'h2', name: 'Other' }
		])
		.run();
	db.insert(schema.user)
		.values([
			{ id: andy.id, householdId: H, email: 'a@x.test', name: 'Andy' },
			{ id: julia.id, householdId: H, email: 'j@x.test', name: 'Julia' },
			{ id: foreign.id, householdId: 'h2', email: 'x@x.test', name: 'X' }
		])
		.run();
	db.insert(schema.contact)
		.values(
			['mia', 'julia'].map((id) => ({ id, householdId: H, createdBy: andy.id, displayName: id }))
		)
		.run();
	db.update(schema.user).set({ selfContactId: 'julia' }).where(eq(schema.user.id, julia.id)).run();
});

describe('a surprise kept from the reader', () => {
	it('is in no count and leaves no empty slot on their card or anybody’s', async () => {
		addItem('Scarf');
		piece('Scarf', 'julia', { hiddenFromRecipient: 1 });
		for (const card of ['julia', 'mia'])
			expect(await offered(julia, card)).toEqual({
				ids: [],
				held: [],
				count: 0,
				line: false,
				empty: 'noStock'
			});
		expect(await offered(andy, 'julia')).toEqual({
			ids: [],
			held: [],
			count: 0,
			line: false,
			empty: 'noneFree'
		});
	});

	it('neither names the item as held nor blocks it for them', async () => {
		addItem('Candle', { count: 2 });
		piece('Candle', 'julia', { hiddenFromRecipient: 1 });
		expect(await offered(julia, 'julia')).toMatchObject({ ids: ['Candle'], held: [] });
		expect((await pickFor(julia, 'julia')).fitting[0]).toMatchObject({ count: 1, free: 1 });
		expect(await offered(andy, 'julia')).toMatchObject({ ids: [], held: ['Candle'] });
	});
});

describe('private and foreign records', () => {
	it('keeps another member’s private item out of list, count and line', async () => {
		addItem('Diary', { visibility: 'private' });
		expect(await offered(julia, 'mia')).toMatchObject({ count: 0, line: false, empty: 'noStock' });
		expect(await offered(andy, 'mia')).toMatchObject({ ids: ['Diary'], line: true });
	});

	it('does not count another member’s private gift against the reader', async () => {
		addItem('Kite', { count: 2 });
		piece('Kite', 'mia', { visibility: 'private' });
		expect((await pickFor(julia, 'mia')).fitting[0]).toMatchObject({ count: 1, free: 1 });
		expect(await offered(julia, 'mia')).toMatchObject({ ids: ['Kite'], held: [] });
		expect(await offered(andy, 'mia')).toMatchObject({ ids: [], held: ['Kite'] });
	});

	it('shows another household nothing', async () => {
		addItem('Scarf');
		expect(await offered(foreign, 'mia')).toMatchObject({
			count: 0,
			line: false,
			empty: 'noStock'
		});
	});
});
