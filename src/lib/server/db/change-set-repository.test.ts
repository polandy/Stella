import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { ChangeSet } from '../domain/change-sets/store';
import {
	createDrizzleChangeSetRepository,
	createDrizzleInverseKeeper
} from './change-set-repository';
import * as schema from './schema';
import { testDb } from '../testing/test-db';

const H = 'household-1';
let db: BunSQLiteDatabase<typeof schema>;
let repo: ReturnType<typeof createDrizzleChangeSetRepository>;

const set = (id = 'set1', memberId = 'u1', createdAt = 100): ChangeSet => ({
	id,
	householdId: H,
	memberId,
	createdAt,
	inverse: [{ type: 'todo.remove', payload: { id: 't1' } }],
	undoneAt: null
});

beforeEach(() => {
	({ db } = testDb());
	db.insert(schema.household).values({ id: H, name: 'H' }).run();
	db.insert(schema.user)
		.values([
			{ id: 'u1', householdId: H, email: 'u1@x.test', name: 'One' },
			{ id: 'u2', householdId: H, email: 'u2@x.test', name: 'Two' }
		])
		.run();
	repo = createDrizzleChangeSetRepository(db);
});

describe('change sets', () => {
	it('insert then find returns the row', async () => {
		expect(await repo.insert(set())).toBe(true);
		expect(await repo.find(H, 'set1')).toEqual(set());
		expect(await repo.find(H, 'nope')).toBeNull();
	});

	it('a second insert with the same id returns false and keeps the first row', async () => {
		await repo.insert(set());
		expect(await repo.insert({ ...set('set1', 'u2', 200), inverse: [] })).toBe(false);
		expect(await repo.find(H, 'set1')).toEqual(set());
	});

	it('find in another household returns null', async () => {
		await repo.insert(set());
		expect(await repo.find('household-2', 'set1')).toBeNull();
	});

	it('keepInverse stores what takes that set back, in its household only', async () => {
		await repo.insert(set());
		await repo.insert(set('set2'));
		const { keepInverse } = createDrizzleInverseKeeper(db);
		await keepInverse(H, 'set1', [{ type: 'note.add' }]);
		await keepInverse('household-2', 'set2', []);
		expect(await repo.find(H, 'set1')).toEqual({ ...set(), inverse: [{ type: 'note.add' }] });
		expect(await repo.find(H, 'set2')).toEqual(set('set2'));
	});

	it('markUndone stores the time', async () => {
		await repo.insert(set());
		await repo.insert(set('set2'));
		await repo.markUndone(H, 'set1', 500);
		expect(await repo.find(H, 'set1')).toEqual({ ...set(), undoneAt: 500 });
		expect(await repo.find(H, 'set2')).toEqual(set('set2'));
	});

	it('markUndone leaves a set of another household alone', async () => {
		await repo.insert(set());
		await repo.markUndone('household-2', 'set1', 500);
		expect(await repo.find(H, 'set1')).toEqual(set());
	});

	it('pruneBefore removes a row older than the limit and keeps a newer one', async () => {
		await repo.insert(set('old', 'u1', 99));
		await repo.insert(set('edge', 'u1', 100));
		await repo.insert(set('new', 'u1', 101));

		expect(await repo.pruneBefore(100)).toBe(1);
		expect(await repo.find(H, 'old')).toBeNull();
		expect(await repo.find(H, 'edge')).not.toBeNull();
		expect(await repo.find(H, 'new')).not.toBeNull();
	});

	it('prunes nothing from an empty table', async () => {
		expect(await repo.pruneBefore(1_000)).toBe(0);
	});

	it('removing a household removes its sets and keeps another household’s', async () => {
		db.insert(schema.household).values({ id: 'household-2', name: 'Other' }).run();
		// The member stays in the first household, so only the household cascade can remove this set.
		await repo.insert({ ...set('gone'), householdId: 'household-2' });
		await repo.insert(set('stays'));
		db.delete(schema.household).where(eq(schema.household.id, 'household-2')).run();
		expect(await repo.find('household-2', 'gone')).toBeNull();
		expect(await repo.find(H, 'stays')).not.toBeNull();
	});

	it('removing the member removes their sets', async () => {
		await repo.insert(set('mine', 'u1'));
		await repo.insert(set('theirs', 'u2'));
		db.delete(schema.user).where(eq(schema.user.id, 'u1')).run();
		expect(await repo.find(H, 'mine')).toBeNull();
		expect(await repo.find(H, 'theirs')).not.toBeNull();
	});
});
