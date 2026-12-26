import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { ChangeSet } from '../domain/change-sets/store';
import type { StoredProposal } from '../domain/change-sets/proposals';
import {
	createDrizzleChangeSetRepository,
	createDrizzleInverseKeeper,
	createDrizzleProposalRepository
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

	it('keepInverse keeps the moment written inside the set', async () => {
		await repo.insert(set());
		await repo.insert(set('set2'));
		const keeper = createDrizzleInverseKeeper(db);
		const moment = { entryId: 'e1', digest: 'abc', contactId: 'c1' };
		await keeper.keepInverse(H, 'set1', [], moment);
		expect(await keeper.momentOf(H, 'set1')).toEqual(moment);
		expect(await keeper.momentOf(H, 'set2')).toBeNull();
		expect(await keeper.momentOf('household-2', 'set1')).toBeNull();
		expect(await repo.find(H, 'set1')).toEqual({ ...set(), inverse: [] });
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

describe('change proposals', () => {
	const MINUTE = 60_000;
	const proposal = (id = 'p1', memberId = 'u1', createdAt = 100): StoredProposal => ({
		id,
		householdId: H,
		memberId,
		createdAt,
		expiresAt: createdAt + 10 * MINUTE,
		changes: [{ key: 'a', action: 'note_add', personId: 'c1', text: 'Hi' }],
		items: { a: { command: { type: 'note.add' }, expect: null } },
		result: null
	});
	let proposals: ReturnType<typeof createDrizzleProposalRepository>;
	beforeEach(() => {
		proposals = createDrizzleProposalRepository(db);
	});

	it('insert then find returns the row, in its household only', async () => {
		await proposals.insert(proposal());
		expect(await proposals.find(H, 'p1')).toEqual(proposal());
		expect(await proposals.find('household-2', 'p1')).toBeNull();
		expect(await proposals.find(H, 'nope')).toBeNull();
	});

	it('keepResult stores the first answer and refuses a second', async () => {
		await proposals.insert(proposal());
		expect(await proposals.keepResult(H, 'p1', { changeSetId: 'p1' })).toBe(true);
		expect(await proposals.keepResult(H, 'p1', { changeSetId: 'other' })).toBe(false);
		expect((await proposals.find(H, 'p1'))?.result).toEqual({ changeSetId: 'p1' });
	});

	it('prune drops an unconfirmed proposal once expired and a confirmed one after a day', async () => {
		const DAY = 24 * 60 * MINUTE;
		await proposals.insert(proposal('expired', 'u1', 0));
		await proposals.insert(proposal('open', 'u1', 5 * MINUTE));
		await proposals.insert(proposal('kept', 'u1', 0));
		await proposals.keepResult(H, 'kept', { changeSetId: 'kept' });
		await proposals.insert(proposal('old', 'u1', -DAY - 1));
		await proposals.keepResult(H, 'old', { changeSetId: 'old' });

		expect(await proposals.prune(10 * MINUTE + 1, DAY)).toBe(2);
		expect(await proposals.find(H, 'expired')).toBeNull();
		expect(await proposals.find(H, 'old')).toBeNull();
		expect(await proposals.find(H, 'open')).not.toBeNull();
		expect(await proposals.find(H, 'kept')).not.toBeNull();
	});

	it('removing the member removes their proposals', async () => {
		await proposals.insert(proposal('mine', 'u1'));
		await proposals.insert(proposal('theirs', 'u2'));
		db.delete(schema.user).where(eq(schema.user.id, 'u1')).run();
		expect(await proposals.find(H, 'mine')).toBeNull();
		expect(await proposals.find(H, 'theirs')).not.toBeNull();
	});
});
