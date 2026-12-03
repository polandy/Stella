import { describe, expect, it } from 'bun:test';
import { createDrizzleMediaReferences } from './media-references';
import { household, photo, user } from './schema';
import { testDb } from '../testing/test-db';

describe('createDrizzleMediaReferences', () => {
	it('names the full file, thumbnail and rendition of every photo, and skips a missing rendition', async () => {
		const { db } = testDb();
		db.insert(household).values({ id: 'h', name: 'H' }).run();
		db.insert(user).values({ id: 'u', householdId: 'h', email: 'u@x.test', name: 'U' }).run();
		const base = { householdId: 'h', createdBy: 'u', mime: 'image/jpeg' };
		db.insert(photo)
			.values([
				{
					...base,
					id: 'p1',
					filePath: 'p1.jpg',
					thumbPath: 'p1_thumb.jpg',
					viewPath: 'p1_view.jpg'
				},
				{ ...base, id: 'p2', filePath: 'p2.jpg', thumbPath: 'p2_thumb.jpg', viewPath: null }
			])
			.run();

		const keys = await createDrizzleMediaReferences(db).referencedKeys();
		expect(keys.sort()).toEqual([
			'p1.jpg',
			'p1_thumb.jpg',
			'p1_view.jpg',
			'p2.jpg',
			'p2_thumb.jpg'
		]);
	});

	it('names nothing without photos', async () => {
		expect(await createDrizzleMediaReferences(testDb().db).referencedKeys()).toEqual([]);
	});
});
