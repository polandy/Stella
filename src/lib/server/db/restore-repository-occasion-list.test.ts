import { describe, expect, it } from 'bun:test';
import { activityWording } from '../i18n/activity-wording';
import type { RestorePlan } from '../domain/archive/restore';
import { restoreTrail } from '../domain/testing';
import { createDrizzleRestoreRepository } from './restore-repository';
import * as schema from './schema';
import { testDb } from '../testing/test-db';

// An entry already here is left as it is, like every other row of a restore (docs/dev/02 §2.15).

const H = 'h-here';

describe('restoring the Christmas list', () => {
	it('keeps the entry already here for the same person and occasion', async () => {
		const { sqlite, db } = testDb();
		db.insert(schema.household).values({ id: H, name: 'Here' }).run();
		db.insert(schema.user)
			.values({ id: 'u-1', householdId: H, email: 'u@x.test', name: 'One' })
			.run();
		db.insert(schema.contact)
			.values(
				['mia', 'ben'].map((id) => ({
					id,
					householdId: H,
					createdBy: 'u-1',
					displayName: id
				}))
			)
			.run();
		const here = {
			householdId: H,
			occasion: 'christmas' as const,
			contactId: 'mia',
			onList: 0,
			updatedAt: 1
		};
		db.insert(schema.giftOccasionPerson).values(here).run();
		const rows = ['mia', 'ben'].map((contact_id) => ({
			household_id: H,
			occasion: 'christmas',
			contact_id,
			on_list: 1,
			updated_at: 2
		}));
		const plan: RestorePlan = {
			householdId: H,
			household: 'Familie Brunner',
			exportedAt: null,
			tables: [{ table: 'gift_occasion_person', rows }],
			mediaPaths: [],
			warnings: []
		};
		const repo = createDrizzleRestoreRepository(db, sqlite, activityWording, { next: () => 'id' });

		const counts = await repo.applyRestore(plan, restoreTrail(H, 'u-1'));

		expect(counts.gift_occasion_person).toEqual({ added: 1, skipped: 1, withoutParent: 0 });
		const kept = db.select().from(schema.giftOccasionPerson).all();
		expect(kept.sort((a, b) => a.contactId.localeCompare(b.contactId))).toEqual([
			{ ...here, contactId: 'ben', onList: 1, updatedAt: 2 },
			here
		]);
	});
});
