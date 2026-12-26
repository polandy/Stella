import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import * as schema from './schema';
import { createDrizzleSessionRepository } from './session-repository';
import { testDb } from '../testing/test-db';

const HOUSEHOLD = 'household-1';
const USER = 'user-1';

let db: BunSQLiteDatabase<typeof schema>;
let repo: ReturnType<typeof createDrizzleSessionRepository>;

beforeEach(() => {
	const { db: freshDb } = testDb();
	db = freshDb;
	db.insert(schema.household).values({ id: HOUSEHOLD, name: 'H' }).run();
	db.insert(schema.user)
		.values({ id: USER, householdId: HOUSEHOLD, email: 'u@example.test', name: 'U' })
		.run();
	repo = createDrizzleSessionRepository(db);
});

describe('createDrizzleSessionRepository', () => {
	it('creates a session and reads it back by id', async () => {
		await repo.create({ id: 'sess-1', userId: USER, expiresAt: 123456, oidcIdToken: null });
		expect(await repo.findById('sess-1')).toEqual({
			id: 'sess-1',
			userId: USER,
			expiresAt: 123456,
			oidcIdToken: null
		});
	});

	it('round-trips the OIDC ID token kept for single logout', async () => {
		await repo.create({
			id: 'sess-1',
			userId: USER,
			expiresAt: 123456,
			oidcIdToken: 'id.token.jwt'
		});
		expect((await repo.findById('sess-1'))?.oidcIdToken).toBe('id.token.jwt');
	});

	it('stores a password sign-in only while that hash is the password of that account', async () => {
		db.insert(schema.user)
			.values({
				id: 'user-2',
				householdId: HOUSEHOLD,
				email: 'v@example.test',
				name: 'V',
				passwordHash: 'theirs'
			})
			.run();
		db.update(schema.user).set({ passwordHash: 'mine' }).where(eq(schema.user.id, USER)).run();
		const session = { id: 'sess-1', userId: USER, expiresAt: 100, oidcIdToken: null };

		expect(await repo.createForPassword(session, 'theirs')).toBe(false);
		expect(await repo.findById('sess-1')).toBeNull();
		expect(await repo.createForPassword(session, 'mine')).toBe(true);
		expect(await repo.findById('sess-1')).toEqual(session);

		db.update(schema.user).set({ passwordHash: null }).where(eq(schema.user.id, USER)).run();
		expect(await repo.createForPassword({ ...session, id: 'sess-2' }, 'mine')).toBe(false);
		expect(await repo.findById('sess-2')).toBeNull();
	});

	it('returns null for an unknown id', async () => {
		expect(await repo.findById('missing')).toBeNull();
	});

	it('updates the expiry in place', async () => {
		await repo.create({ id: 'sess-1', userId: USER, expiresAt: 100, oidcIdToken: null });
		await repo.updateExpiry('sess-1', 999);
		expect((await repo.findById('sess-1'))?.expiresAt).toBe(999);
	});

	it('deletes a session', async () => {
		await repo.create({ id: 'sess-1', userId: USER, expiresAt: 100, oidcIdToken: null });
		await repo.delete('sess-1');
		expect(await repo.findById('sess-1')).toBeNull();
	});
});
