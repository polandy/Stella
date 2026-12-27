import { expect, it } from 'bun:test';
import * as schema from './schema';
import { createDrizzleWhatsNewSeenStore } from './whats-new-seen-store';
import { testDb } from '../testing/test-db';

it('keeps the seen version per member, null until one is stored', async () => {
	const { db } = testDb();
	db.insert(schema.household).values({ id: 'h', name: 'H' }).run();
	db.insert(schema.user)
		.values([
			{ id: 'u1', householdId: 'h', email: 'a@x.test', name: 'A' },
			{ id: 'u2', householdId: 'h', email: 'b@x.test', name: 'B' }
		])
		.run();
	const seen = createDrizzleWhatsNewSeenStore(db);
	expect(await seen.read('u1')).toBeNull();

	await seen.store('u1', '0.1.36');

	expect(await seen.read('u1')).toBe('0.1.36');
	expect(await seen.read('u2')).toBeNull();
});
