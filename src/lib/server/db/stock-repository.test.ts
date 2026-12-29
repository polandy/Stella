import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { Viewer } from '../access/visibility';
import type { StockItem } from '../domain/gifts/stock';
import * as schema from './schema';
import { createDrizzleStockRepository } from './stock-repository';
import { testDb } from '../testing/test-db';

// The stock as each member reads it (docs/dev/02 §2.25.17): another household never, a private item only its author, a surprise piece never counted for the member it is kept from.

const H = 'h1';
const ANDY = 'u-andy';
const JULIA = 'u-julia';
const andy: Viewer = { id: ANDY, householdId: H };
const julia: Viewer = { id: JULIA, householdId: H };
const foreign: Viewer = { id: 'u-x', householdId: 'h2' };

let db: BunSQLiteDatabase<typeof schema>;
let repo: ReturnType<typeof createDrizzleStockRepository>;

const item = (over: Partial<StockItem> = {}): StockItem => ({
	id: 'st-1',
	householdId: H,
	createdBy: ANDY,
	visibility: 'shared',
	title: 'Lego fire station',
	note: null,
	url: null,
	value: 30,
	count: 3,
	ageFrom: 6,
	ageTo: null,
	boughtOn: '2026-11-02',
	boughtAt: 'Toy shop',
	storedAt: 'Attic',
	ean: null,
	description: null,
	createdAt: 1,
	updatedAt: 1,
	...over
});

/** A gift taken from the item: for whom, by whom, kept from them or not. */
function piece(id: string, over: Partial<typeof schema.gift.$inferInsert> = {}) {
	db.insert(schema.gift)
		.values({
			id,
			contactId: 'mia',
			createdBy: ANDY,
			state: 'bought',
			title: 'Lego fire station',
			stockItemId: 'st-1',
			...over
		})
		.run();
}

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
			{ id: ANDY, householdId: H, email: 'a@x.test', name: 'Andy' },
			{ id: JULIA, householdId: H, email: 'j@x.test', name: 'Julia' },
			{ id: 'u-x', householdId: 'h2', email: 'x@x.test', name: 'X' }
		])
		.run();
	db.insert(schema.contact)
		.values(
			['mia', 'julia'].map((id) => ({ id, householdId: H, createdBy: ANDY, displayName: id }))
		)
		.run();
	db.update(schema.user).set({ selfContactId: 'julia' }).where(eq(schema.user.id, JULIA)).run();
	repo = createDrizzleStockRepository(db);
});

describe('reads', () => {
	it('returns an item stored whole, with nothing handed out', async () => {
		await repo.insert(item());
		expect(await repo.findVisibleTo(julia, 'st-1')).toEqual({
			item: item(),
			hidden: 0,
			assigned: 0,
			given: 0,
			photoId: null
		});
	});

	it('stores a code and a description, and empties them again', async () => {
		const worded = item({ ean: '0746775036744', description: 'Ages 6+\nTwo players' });
		await repo.insert(worded);
		expect((await repo.findVisibleTo(andy, 'st-1'))?.item).toEqual(worded);
		await repo.update(H, item());
		expect((await repo.findVisibleTo(andy, 'st-1'))?.item).toEqual(item());
	});

	it('never shows an item to another household, by list or by id', async () => {
		await repo.insert(item());
		expect(await repo.listVisibleTo(foreign)).toEqual([]);
		expect(await repo.findVisibleTo(foreign, 'st-1')).toBeNull();
		expect((await repo.listVisibleTo(andy)).map((r) => r.item.id)).toEqual(['st-1']);
	});

	it('shows a private item to its author only', async () => {
		await repo.insert(item({ visibility: 'private' }));
		expect(await repo.findVisibleTo(julia, 'st-1')).toBeNull();
		expect((await repo.findVisibleTo(andy, 'st-1'))?.item.id).toBe('st-1');
	});

	it('lists newest first', async () => {
		await repo.insert(item({ id: 'st-old', createdAt: 1 }));
		await repo.insert(item({ id: 'st-new', createdAt: 5 }));
		expect((await repo.listVisibleTo(andy)).map((r) => r.item.id)).toEqual(['st-new', 'st-old']);
	});

	it('counts the pieces handed out and given', async () => {
		await repo.insert(item());
		piece('g-1');
		piece('g-2', { state: 'given', givenOn: '2026-12-24' });
		expect(await repo.findVisibleTo(andy, 'st-1')).toMatchObject({
			hidden: 0,
			assigned: 2,
			given: 1
		});
	});

	it('does not count a surprise piece for the member it is kept from', async () => {
		await repo.insert(item({ count: 2 }));
		piece('g-surprise', { contactId: 'julia', hiddenFromRecipient: 1 });
		expect(await repo.findVisibleTo(julia, 'st-1')).toMatchObject({ hidden: 1, assigned: 0 });
		expect(await repo.findVisibleTo(andy, 'st-1')).toMatchObject({ hidden: 0, assigned: 1 });
	});

	it('hides a box whose every piece is a surprise for the member', async () => {
		await repo.insert(item({ count: 1 }));
		piece('g-surprise', { contactId: 'julia', hiddenFromRecipient: 1 });
		expect(await repo.listVisibleTo(julia)).toEqual([]);
		expect(await repo.findVisibleTo(julia, 'st-1')).toBeNull();
		expect((await repo.listVisibleTo(andy)).map((r) => r.item.id)).toEqual(['st-1']);
	});
});

describe('piecesVisibleTo', () => {
	it('lists each piece with its person, open ones first, then the given ones by day', async () => {
		await repo.insert(item());
		piece('g-given', { state: 'given', givenOn: '2026-02-14', createdAt: 1 });
		piece('g-open', {
			contactId: 'julia',
			whenKind: 'on_date',
			whenOn: '2026-12-24',
			createdAt: 2
		});
		expect(await repo.piecesVisibleTo(andy, ['st-1'])).toEqual([
			{
				stockItemId: 'st-1',
				giftId: 'g-open',
				contactId: 'julia',
				contactName: 'julia',
				avatarPhotoId: null,
				state: 'bought',
				when: { kind: 'on_date', on: '2026-12-24' },
				givenOn: null
			},
			{
				stockItemId: 'st-1',
				giftId: 'g-given',
				contactId: 'mia',
				contactName: 'mia',
				avatarPhotoId: null,
				state: 'given',
				when: null,
				givenOn: '2026-02-14'
			}
		]);
	});

	it('never lists a surprise piece to the member it is kept from, nor another household’s', async () => {
		await repo.insert(item({ count: 2 }));
		piece('g-surprise', { contactId: 'julia', hiddenFromRecipient: 1 });
		piece('g-mia');
		expect((await repo.piecesVisibleTo(julia, ['st-1'])).map((p) => p.giftId)).toEqual(['g-mia']);
		expect((await repo.piecesVisibleTo(andy, ['st-1'])).map((p) => p.giftId).sort()).toEqual([
			'g-mia',
			'g-surprise'
		]);
		expect(await repo.piecesVisibleTo(foreign, ['st-1'])).toEqual([]);
	});

	it('reads nothing for no items', async () => {
		expect(await repo.piecesVisibleTo(andy, [])).toEqual([]);
	});
});

describe('writes', () => {
	it('updates an item of its household', async () => {
		await repo.insert(item());
		await repo.update(H, item({ title: 'Lego police', count: 5, updatedAt: 2 }));
		expect((await repo.findVisibleTo(andy, 'st-1'))?.item).toMatchObject({
			title: 'Lego police',
			count: 5
		});
	});

	it('changes nothing for another household, neither update nor remove', async () => {
		await repo.insert(item());
		await repo.update('h2', item({ title: 'taken over' }));
		await repo.remove('h2', 'st-1');
		expect((await repo.findVisibleTo(andy, 'st-1'))?.item.title).toBe('Lego fire station');
	});

	it('removes an item, its gifts staying with their people, unlinked', async () => {
		await repo.insert(item());
		piece('g-1');
		await repo.remove(H, 'st-1');
		expect(await repo.findVisibleTo(andy, 'st-1')).toBeNull();
		expect(
			db
				.select()
				.from(schema.gift)
				.all()
				.map((g) => [g.id, g.stockItemId])
		).toEqual([['g-1', null]]);
	});
});
