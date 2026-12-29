import { beforeEach, describe, expect, it } from 'bun:test';
import type { Viewer } from '../access/visibility';
import { testDb } from '../testing/test-db';
import { createDrizzleGiftRepository } from './gift-repository';
import * as schema from './schema';

const H = 'household-1';
const andy: Viewer = { id: 'andy', householdId: H };
const julia: Viewer = { id: 'julia', householdId: H };

let db: ReturnType<typeof testDb>['db'];

const item = (id: string, visibility: 'shared' | 'private') =>
	db
		.insert(schema.giftStockItem)
		.values({ id, householdId: H, createdBy: 'andy', visibility, title: id, count: 2 })
		.run();
const picture = (id: string, stockItemId: string) =>
	db
		.insert(schema.photo)
		.values({
			id,
			householdId: H,
			createdBy: 'andy',
			visibility: 'shared',
			giftStockItemId: stockItemId,
			filePath: `${id}.jpg`,
			thumbPath: `${id}.jpg`,
			mime: 'image/jpeg',
			width: 4,
			height: 3
		})
		.run();
const present = (id: string, stockItemId: string | null) =>
	db
		.insert(schema.gift)
		.values({
			id,
			contactId: 'mia',
			createdBy: 'andy',
			visibility: 'shared',
			state: 'bought',
			title: id,
			stockItemId
		})
		.run();
const pictureSeenBy = async (viewer: Viewer) =>
	Object.fromEntries(
		(await createDrizzleGiftRepository(db).listForContactVisibleTo(viewer, 'mia')).map((g) => [
			g.id,
			g.stockPhotoId
		])
	);

beforeEach(() => {
	db = testDb().db;
	db.insert(schema.household).values({ id: H, name: 'H' }).run();
	db.insert(schema.user)
		.values([
			{ id: 'andy', householdId: H, email: 'a@x.test', name: 'Andy' },
			{ id: 'julia', householdId: H, email: 'j@x.test', name: 'Julia' }
		])
		.run();
	db.insert(schema.contact)
		.values({
			id: 'mia',
			householdId: H,
			createdBy: 'andy',
			visibility: 'shared',
			displayName: 'M'
		})
		.run();
});

describe('the picture of a gift taken from the stock (§2.25.17)', () => {
	it("is the item's for whoever may see the item", async () => {
		item('kite', 'shared');
		picture('ph-kite', 'kite');
		present('g-kite', 'kite');
		expect(await pictureSeenBy(julia)).toEqual({ 'g-kite': 'ph-kite' });
	});

	it('is none for a member who may not see the item, though they see the gift', async () => {
		item('secret', 'private');
		picture('ph-secret', 'secret');
		present('g-secret', 'secret');
		expect(await pictureSeenBy(julia)).toEqual({ 'g-secret': null });
		expect(await pictureSeenBy(andy)).toEqual({ 'g-secret': 'ph-secret' });
	});

	it('is none for an item without a picture, and for a gift never in the stock', async () => {
		item('plain', 'shared');
		item('other', 'shared');
		picture('ph-other', 'other');
		present('g-plain', 'plain');
		present('g-own', null);
		expect(await pictureSeenBy(andy)).toEqual({ 'g-plain': null, 'g-own': null });
	});
});
