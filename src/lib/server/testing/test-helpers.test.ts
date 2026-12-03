import { describe, expect, it } from 'bun:test';
import { testConfig } from './test-config';
import { testDb } from './test-db';
import * as schema from '../db/schema';

describe('testConfig', () => {
	it('is local sign-in only, nothing linked', () => {
		const config = testConfig();
		expect(config.auth).toEqual({ local: true, oidc: false });
		expect([config.immich, config.nextcloud, config.assistant]).toEqual([null, null, null]);
	});

	it('takes an override whole and leaves the rest', () => {
		const config = testConfig({ auth: { local: false, oidc: true }, giftCurrency: 'EUR' });
		expect(config.auth).toEqual({ local: false, oidc: true });
		expect(config.giftCurrency).toBe('EUR');
		expect(config.oidc.scopes).toBe('openid');
	});

	it('gives each call its own object', () => {
		expect(testConfig().oidc).not.toBe(testConfig().oidc);
	});
});

describe('testDb', () => {
	it('is migrated and enforces foreign keys', () => {
		const { db } = testDb();
		expect(db.select().from(schema.household).all()).toEqual([]);
		expect(() =>
			db
				.insert(schema.user)
				.values({ id: 'u', householdId: 'missing', email: 'a@x.test', name: 'A' })
				.run()
		).toThrow('FOREIGN KEY');
	});

	it('is a database of its own per call', () => {
		const first = testDb();
		const second = testDb();
		first.db.insert(schema.household).values({ id: 'h', name: 'H' }).run();
		expect(second.db.select().from(schema.household).all()).toEqual([]);
	});
});
