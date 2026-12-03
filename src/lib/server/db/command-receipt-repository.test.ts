import { beforeEach, describe, expect, it } from 'bun:test';
import { type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { createDrizzleCommandReceiptRepository } from './command-receipt-repository';
import * as schema from './schema';
import { testDb } from '../testing/test-db';

const H = 'household-1';
let db: BunSQLiteDatabase<typeof schema>;
let repo: ReturnType<typeof createDrizzleCommandReceiptRepository>;

const claim = (id = 'cmd1', memberId = 'u1', claimedAt = 100) => ({
	id,
	memberId,
	householdId: H,
	type: 'moment.capture' as const,
	claimedAt
});

beforeEach(() => {
	const { db: freshDb } = testDb();
	db = freshDb;
	db.insert(schema.household).values({ id: H, name: 'H' }).run();
	db.insert(schema.user)
		.values([
			{ id: 'u1', householdId: H, email: 'u1@x.test', name: 'One' },
			{ id: 'u2', householdId: H, email: 'u2@x.test', name: 'Two' }
		])
		.run();
	repo = createDrizzleCommandReceiptRepository(db);
});

describe('command receipts', () => {
	it('claims a new id, and hands the claim back to anyone claiming it again', async () => {
		expect(await repo.claim(claim())).toBeNull();
		expect(await repo.claim(claim('cmd1', 'u2', 200))).toEqual({
			...claim(),
			status: 'pending',
			result: null
		});
	});

	it('keeps the result of an applied command, as it was', async () => {
		await repo.claim(claim());
		const result = { entryId: 'e1', mentionedContactIds: ['a', 'b'], linkSuggestion: null };
		await repo.complete('cmd1', result, 150);

		expect(await repo.claim(claim('cmd1', 'u1', 300))).toMatchObject({ status: 'applied', result });
	});

	it('releases a claim so the id can be claimed afresh', async () => {
		await repo.claim(claim());
		await repo.release('cmd1');
		expect(await repo.claim(claim('cmd1', 'u1', 300))).toBeNull();
	});

	it('lets only the run that saw the claim stale take it over', async () => {
		await repo.claim(claim());
		expect(await repo.reclaim('cmd1', 100, 500)).toBe(true);
		// A second run that also saw it at 100 is too late: the claim is now dated 500.
		expect(await repo.reclaim('cmd1', 100, 600)).toBe(false);
		expect(await repo.claim(claim('cmd1', 'u1', 700))).toMatchObject({
			status: 'pending',
			claimedAt: 500
		});
	});

	it('finds a receipt by id, and nothing for an id never seen', async () => {
		await repo.claim(claim());
		await repo.complete('cmd1', { entryId: 'e1' }, 150);
		expect(await repo.find('cmd1')).toMatchObject({
			memberId: 'u1',
			status: 'applied',
			result: { entryId: 'e1' }
		});
		expect(await repo.find('nope')).toBeNull();
	});

	it('never takes over an applied command', async () => {
		await repo.claim(claim());
		await repo.complete('cmd1', { ok: true }, 150);
		expect(await repo.reclaim('cmd1', 100, 500)).toBe(false);
	});

	it('prunes receipts claimed before the cutoff and keeps the one claimed at it', async () => {
		await repo.claim(claim('old', 'u1', 99));
		await repo.complete('old', {}, 99);
		await repo.claim(claim('stale-pending', 'u1', 50));
		await repo.claim(claim('edge', 'u1', 100));
		await repo.claim(claim('new', 'u1', 101));

		expect(await repo.pruneBefore(100)).toBe(2);
		expect(await repo.find('old')).toBeNull();
		expect(await repo.find('stale-pending')).toBeNull();
		expect(await repo.find('edge')).not.toBeNull();
		expect(await repo.find('new')).not.toBeNull();
	});

	it('prunes nothing from an empty book', async () => {
		expect(await repo.pruneBefore(1_000)).toBe(0);
	});
});
