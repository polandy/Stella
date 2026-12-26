import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { sequentialIds } from '../domain/testing';
import { createDrizzleIdentityStore } from './identity-store';
import * as schema from './schema';
import { testDb } from '../testing/test-db';

// Each lookup says whether an admin removed the user, so the planner turns them away instead of provisioning a fresh account (docs/dev/02 §2.1.2).

let db: BunSQLiteDatabase<typeof schema>;
let store: ReturnType<typeof createDrizzleIdentityStore>;

beforeEach(() => {
	const { db: freshDb } = testDb();
	db = freshDb;
	store = createDrizzleIdentityStore(db, sequentialIds(), 'authelia');
	db.insert(schema.household).values({ id: 'h', name: 'H' }).run();
	db.insert(schema.user)
		.values([
			{ id: 'u-andy', householdId: 'h', email: 'andy@x.test', name: 'Andy' },
			{ id: 'u-nina', householdId: 'h', email: 'nina@x.test', name: 'Nina', removedAt: 1 }
		])
		.run();
	db.insert(schema.identity)
		.values([
			{ id: 'i-andy', userId: 'u-andy', provider: 'authelia', issuer: 'iss', subject: 'andy' },
			{ id: 'i-nina', userId: 'u-nina', provider: 'authelia', issuer: 'iss', subject: 'nina' }
		])
		.run();
});

describe('createDrizzleIdentityStore', () => {
	it('finds the user behind an identity, and whether they were removed', async () => {
		expect(await store.findUserByIssuerSubject('iss', 'andy')).toEqual({
			id: 'u-andy',
			removed: false
		});
		expect(await store.findUserByIssuerSubject('iss', 'nina')).toEqual({
			id: 'u-nina',
			removed: true
		});
		expect(await store.findUserByIssuerSubject('other-iss', 'andy')).toBeNull();
	});

	it('finds the user behind an email the same way', async () => {
		expect(await store.findUserByEmail('nina@x.test')).toEqual({ id: 'u-nina', removed: true });
		expect(await store.findUserByEmail('nobody@x.test')).toBeNull();
	});

	it('leaves a locked role alone when SSO syncs roles, and still syncs an unlocked one', async () => {
		db.insert(schema.user)
			.values([
				{
					id: 'u-locked',
					householdId: 'h',
					email: 'l@x.test',
					name: 'L',
					role: 'admin',
					roleLocked: 1
				},
				{
					id: 'u-open',
					householdId: 'h',
					email: 'o@x.test',
					name: 'O',
					role: 'admin',
					roleLocked: 0
				}
			])
			.run();
		const profile = (id: string) => ({ name: `${id} new`, email: `${id}@new.test` });
		await store.updateRoleAndProfile('u-locked', { role: 'member', profile: profile('l') });
		await store.updateRoleAndProfile('u-open', { role: 'member', profile: null });
		const stored = (id: string) =>
			db
				.select({ role: schema.user.role, name: schema.user.name, email: schema.user.email })
				.from(schema.user)
				.where(eq(schema.user.id, id))
				.get();
		expect(stored('u-locked')).toEqual({ role: 'admin', name: 'l new', email: 'l@new.test' });
		expect(stored('u-open')).toEqual({ role: 'member', name: 'O', email: 'o@x.test' });
	});
});
