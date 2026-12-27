import { beforeEach, describe, expect, it } from 'bun:test';
import { type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { Viewer } from '../access/visibility';
import { testDb } from '../testing/test-db';
import { createDrizzleRelatedRowStore } from './related-row-store';
import * as schema from './schema';

// Which tag `putTag` gives back; taking a whole change set back is specified with the change sets.

const H = 'household-1';
const viewer: Viewer = { id: 'user-1', householdId: H };

let db: BunSQLiteDatabase<typeof schema>;
let store: ReturnType<typeof createDrizzleRelatedRowStore>;

const tagRow = (id: string, name: string) => ({
	id,
	householdId: H,
	name,
	color: 'green',
	createdAt: 0,
	updatedAt: 0
});
const carried = () => db.select().from(schema.contactTag).all();
const tagIds = () =>
	db
		.select({ id: schema.tag.id })
		.from(schema.tag)
		.all()
		.map(({ id }) => id)
		.sort();

beforeEach(() => {
	({ db } = testDb());
	db.insert(schema.household).values({ id: H, name: 'H' }).run();
	db.insert(schema.user)
		.values({ id: 'user-1', householdId: H, email: 'u1@x.test', name: 'One' })
		.run();
	db.insert(schema.contact)
		.values({ id: 'mara', householdId: H, createdBy: 'user-1', displayName: 'Mara' })
		.run();
	store = createDrizzleRelatedRowStore(db);
});

describe('putTag', () => {
	it.each(['Österreich', 'österreich'])(
		'gives the tag of that name made since as %s, making no second one',
		async (madeSince) => {
			db.insert(schema.tag).values(tagRow('t-new', madeSince)).run();
			await store.putTag(viewer, 'mara', tagRow('t-old', 'Österreich'));
			expect(carried()).toEqual([{ contactId: 'mara', tagId: 't-new' }]);
			expect(tagIds()).toEqual(['t-new']);
		}
	);

	it('prefers the tag itself to another of its name', async () => {
		db.insert(schema.tag)
			.values([tagRow('t-new', 'Österreich'), tagRow('t-old', 'österreich')])
			.run();
		await store.putTag(viewer, 'mara', tagRow('t-old', 'Österreich'));
		expect(carried()).toEqual([{ contactId: 'mara', tagId: 't-old' }]);
	});

	it('makes the tag again when none of that name is left', async () => {
		await store.putTag(viewer, 'mara', tagRow('t-old', 'Österreich'));
		expect(carried()).toEqual([{ contactId: 'mara', tagId: 't-old' }]);
		expect(tagIds()).toEqual(['t-old']);
	});
});
