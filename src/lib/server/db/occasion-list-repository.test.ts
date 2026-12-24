import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { OccasionListStore } from '../domain/gifts/occasion-list';
import { testDb } from '../testing/test-db';
import { createDrizzleOccasionListStore } from './occasion-list-repository';
import * as schema from './schema';

let db: BunSQLiteDatabase<typeof schema>;
let store: OccasionListStore;

beforeEach(() => {
	({ db } = testDb());
	store = createDrizzleOccasionListStore(db);
	db.insert(schema.household)
		.values([
			{ id: 'h1', name: 'H' },
			{ id: 'h2', name: 'Other' }
		])
		.run();
	db.insert(schema.user)
		.values({ id: 'u1', householdId: 'h1', email: 'u@x.test', name: 'U' })
		.run();
	db.insert(schema.contact)
		.values(
			['anna', 'ben'].map((id) => ({ id, householdId: 'h1', createdBy: 'u1', displayName: id }))
		)
		.run();
});

const rows = () => db.select().from(schema.giftOccasionPerson).all();

describe('occasion list store', () => {
	it('set then entries returns the entry', async () => {
		await store.set('h1', 'christmas', 'anna', true, 10);
		await store.set('h1', 'christmas', 'ben', false, 11);

		const entries = await store.entries('h1', 'christmas');

		expect(entries.sort((a, b) => a.contactId.localeCompare(b.contactId))).toEqual([
			{ contactId: 'anna', onList: true },
			{ contactId: 'ben', onList: false }
		]);
	});

	it('set twice keeps one row with the last value', async () => {
		await store.set('h1', 'christmas', 'anna', true, 10);
		await store.set('h1', 'christmas', 'anna', false, 20);

		expect(rows()).toEqual([
			{ householdId: 'h1', occasion: 'christmas', contactId: 'anna', onList: 0, updatedAt: 20 }
		]);
	});

	it('clear removes it', async () => {
		await store.set('h1', 'christmas', 'anna', true, 10);
		await store.set('h1', 'christmas', 'ben', true, 10);

		await store.clear('h1', 'christmas', 'anna');

		expect(await store.entries('h1', 'christmas')).toEqual([{ contactId: 'ben', onList: true }]);
	});

	it('entries of another household are not returned', async () => {
		await store.set('h1', 'christmas', 'anna', true, 10);

		expect(await store.entries('h2', 'christmas')).toEqual([]);
		await store.clear('h2', 'christmas', 'anna');
		expect(rows()).toHaveLength(1);
	});

	it('removing the person removes the entry', async () => {
		await store.set('h1', 'christmas', 'anna', true, 10);

		db.delete(schema.contact).where(eq(schema.contact.id, 'anna')).run();

		expect(rows()).toEqual([]);
	});
});
