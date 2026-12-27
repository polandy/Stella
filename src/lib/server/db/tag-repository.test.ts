import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { Viewer } from '../access/visibility';
import { assignTagByName, type NewTag } from '../domain/tags/tags';
import * as schema from './schema';
import { createDrizzleTagListReads } from './tag-list-reads';
import { createDrizzleTagRepository } from './tag-repository';
import { testDb } from '../testing/test-db';

// Case-insensitive lookup, idempotent assignment, and the household-wide count and deletes behind pruning; the lists are specified in `tag-list-reads.test.ts`.

const H = 'household-1';
const U1 = 'user-1';
const U2 = 'user-2';
const viewerU1: Viewer = { id: U1, householdId: H };

let db: BunSQLiteDatabase<typeof schema>;
let repo: ReturnType<typeof createDrizzleTagRepository>;
/** The read model, to see what the writes left behind. */
let lists: ReturnType<typeof createDrizzleTagListReads>;

const tag = (over: Partial<NewTag>): NewTag => ({
	id: 't',
	householdId: H,
	name: 'Family',
	color: 'green',
	createdAt: 0,
	updatedAt: 0,
	...over
});

beforeEach(() => {
	const { db: freshDb } = testDb();
	db = freshDb;
	db.insert(schema.household).values({ id: H, name: 'H' }).run();
	db.insert(schema.user)
		.values([
			{ id: U1, householdId: H, email: 'u1@x.test', name: 'One' },
			{ id: U2, householdId: H, email: 'u2@x.test', name: 'Two' }
		])
		.run();
	db.insert(schema.contact)
		.values([
			{
				id: 'c-shared',
				householdId: H,
				createdBy: U1,
				visibility: 'shared',
				displayName: 'Shared'
			},
			{ id: 'c-priv', householdId: H, createdBy: U1, visibility: 'private', displayName: 'Private' }
		])
		.run();
	repo = createDrizzleTagRepository(db);
	lists = createDrizzleTagListReads(db);
});

describe('tags', () => {
	it('finds a tag by name case-insensitively', async () => {
		await repo.insert(tag({ id: 't-fam', name: 'Family' }));
		expect((await repo.findByName(H, 'family'))?.id).toBe('t-fam');
		expect(await repo.findByName(H, 'nope')).toBeNull();
	});

	it('finds a tag whose name starts with a capital umlaut, however it is typed', async () => {
		await repo.insert(tag({ id: 't-at', name: 'Österreich' }));
		for (const typed of ['Österreich', 'österreich', 'ÖSTERREICH']) {
			expect((await repo.findByName(H, typed))?.id).toBe('t-at');
		}
		expect(await repo.findByName(H, 'Osterreich')).toBeNull();
	});

	it('gives the tag Österreich to a second person', async () => {
		let made = 0;
		const deps = { tags: repo, ids: { next: () => `t-${made++}` }, clock: { now: () => 0 } };
		const first = await assignTagByName(deps, H, 'c-shared', 'Österreich');
		expect(await assignTagByName(deps, H, 'c-priv', 'Österreich')).toBe(first);
		expect(await repo.countAssignments(first)).toBe(2);
		expect((await lists.listByHousehold(H)).map((t) => t.name)).toEqual(['Österreich']);
	});

	it('takes the exact spelling among tags that differ only in case, else the oldest', async () => {
		await repo.insert(tag({ id: 't-1', name: 'ÖSTERREICH', createdAt: 3 }));
		await repo.insert(tag({ id: 't-2', name: 'österreich', createdAt: 1 }));
		await repo.insert(tag({ id: 't-3', name: 'Österreich', createdAt: 2 }));
		expect((await repo.findByName(H, 'Österreich'))?.id).toBe('t-3');
		expect((await repo.findByName(H, 'öSTERREICH'))?.id).toBe('t-2');
	});

	it('does not find the tag of another household', async () => {
		db.insert(schema.household).values({ id: 'household-2', name: 'Other' }).run();
		await repo.insert(tag({ id: 't-else', householdId: 'household-2', name: 'Österreich' }));
		expect(await repo.findByName(H, 'Österreich')).toBeNull();
	});

	it('assigns idempotently and unassigns', async () => {
		await repo.insert(tag({ id: 't-fam' }));
		await repo.assign('c-shared', 't-fam');
		await repo.assign('c-shared', 't-fam'); // duplicate — must not error or duplicate
		expect(await lists.listForContactVisibleTo(viewerU1, 'c-shared')).toHaveLength(1);
		await repo.unassign('c-shared', 't-fam');
		expect(await lists.listForContactVisibleTo(viewerU1, 'c-shared')).toHaveLength(0);
	});
});

describe('assignments across the household', () => {
	beforeEach(async () => {
		await repo.insert(tag({ id: 't-fam', name: 'Family' }));
		await repo.assign('c-shared', 't-fam');
		await repo.assign('c-priv', 't-fam');
	});

	// "Nobody carries it" must mean the whole household, or U2 could delete a tag still on U1's private contact.
	it('counts assignments across the household, including contacts the viewer cannot see', async () => {
		expect(await repo.countAssignments('t-fam')).toBe(2);
		await repo.unassign('c-shared', 't-fam');
		expect(await repo.countAssignments('t-fam')).toBe(1);
		await repo.unassign('c-priv', 't-fam');
		expect(await repo.countAssignments('t-fam')).toBe(0);
	});

	it('deletes a tag and, with it, nothing else', async () => {
		await repo.insert(tag({ id: 't-other', name: 'Other' }));
		await repo.assign('c-shared', 't-other');
		await repo.deleteTag(H, 't-fam');
		expect(await repo.findByName(H, 'Family')).toBeNull();
		expect((await lists.listByHousehold(H)).map((t) => t.id)).toEqual(['t-other']);
		expect(await lists.listForContactVisibleTo(viewerU1, 'c-shared')).toHaveLength(1);
	});

	// A deleted contact's assignments go by cascade, never through `unassign`, so its last tags are swept separately.
	it('sweeps up the tags a deleted contact left behind, and only those', async () => {
		await repo.insert(tag({ id: 't-solo', name: 'Solo' }));
		await repo.assign('c-priv', 't-solo');
		db.delete(schema.contact).where(eq(schema.contact.id, 'c-priv')).run();

		expect(await repo.deleteOrphans(H)).toBe(1);
		expect((await lists.listByHousehold(H)).map((t) => t.id)).toEqual(['t-fam']);
	});

	// `removeTag` takes `tagId` straight from the form, so the household scope is what stops a forged id deleting another household's tag.
	it('refuses to delete a tag belonging to another household', async () => {
		db.insert(schema.household).values({ id: 'household-3', name: 'Theirs' }).run();
		await repo.insert(tag({ id: 't-theirs', householdId: 'household-3', name: 'Theirs' }));

		await repo.deleteTag(H, 't-theirs');

		expect((await lists.listByHousehold('household-3')).map((t) => t.id)).toEqual(['t-theirs']);
		// …and the same call still deletes the household's own tag, so the scoping is no no-op.
		await repo.deleteTag(H, 't-fam');
		expect(await repo.findByName(H, 'Family')).toBeNull();
	});

	it('leaves a tag of another household alone', async () => {
		db.insert(schema.household).values({ id: 'household-2', name: 'Other' }).run();
		await repo.insert(tag({ id: 't-elsewhere', householdId: 'household-2', name: 'Elsewhere' }));

		expect(await repo.deleteOrphans(H)).toBe(0);
		expect((await lists.listByHousehold('household-2')).map((t) => t.id)).toEqual(['t-elsewhere']);
	});
});
