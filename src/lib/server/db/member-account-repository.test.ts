import { beforeEach, describe, expect, it } from 'bun:test';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { createDrizzleMemberAccountRepository } from './member-account-repository';
import * as schema from './schema';
import { testDb } from '../testing/test-db';

// The member-removal confirm counts every private record the member leaves behind (docs/dev/02 §2.1).

const H = 'h1';
const ANDY = 'u-andy';
const JULIA = 'u-julia';

let db: BunSQLiteDatabase<typeof schema>;

beforeEach(() => {
	db = testDb().db;
	db.insert(schema.household).values({ id: H, name: 'H' }).run();
	db.insert(schema.user)
		.values([
			{ id: ANDY, householdId: H, email: 'a@x.test', name: 'Andy' },
			{ id: JULIA, householdId: H, email: 'j@x.test', name: 'Julia' }
		])
		.run();
	db.insert(schema.contact)
		.values({ id: 'mia', householdId: H, createdBy: JULIA, displayName: 'Mia' })
		.run();
});

/** One private and one shared record of each kind that only gift_group, the stock, to-dos and outing ideas have. */
function seedNewerKinds(createdBy: string) {
	const both = ['private', 'shared'] as const;
	for (const visibility of both) {
		const id = `${createdBy}-${visibility}`;
		db.insert(schema.giftGroup)
			.values({ id: `gg-${id}`, householdId: H, createdBy, title: 'Puzzle', visibility })
			.run();
		db.insert(schema.giftStockItem)
			.values({ id: `st-${id}`, householdId: H, createdBy, title: 'Lego', count: 1, visibility })
			.run();
		db.insert(schema.todo)
			.values({ id: `td-${id}`, contactId: 'mia', createdBy, title: 'Call', visibility })
			.run();
		db.insert(schema.activityIdea)
			.values({ id: `ai-${id}`, contactId: 'mia', createdBy, title: 'Zoo', visibility })
			.run();
	}
}

describe('countPrivateRecords', () => {
	it('counts a private gift group, stock item, to-do and outing idea, never a shared one or another member’s', async () => {
		seedNewerKinds(ANDY);
		seedNewerKinds(JULIA);
		expect(await createDrizzleMemberAccountRepository(db).countPrivateRecords(ANDY)).toBe(4);
	});

	it('counts nothing for a member with only shared records', async () => {
		db.insert(schema.giftStockItem)
			.values({ id: 'st', householdId: H, createdBy: ANDY, title: 'Lego', count: 1 })
			.run();
		expect(await createDrizzleMemberAccountRepository(db).countPrivateRecords(ANDY)).toBe(0);
	});
});
