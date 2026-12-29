import { beforeEach, describe, expect, it } from 'bun:test';
import { Database } from 'bun:sqlite';
import { type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { registerFirstAdmin } from '../auth/accounts';
import { acceptInvitation, createInvitation } from '../auth/invitations';
import { createSession, validateSessionToken } from '../auth/session';
import { SIGNED_OUT_PATH } from '../auth/oidc/logout';
import type { Clock } from '../clock';
import * as schema from '../db/schema';
import type { IdGenerator } from '../id';
import { createAuthServices } from './auth';
import { createServices } from './app-services';
import { testDb } from '../testing/test-db';
import { testConfig } from '../testing/test-config';

// The auth group over in-memory SQLite: each repository exists once, so the `accounts` an edge reads is the one the use-cases write.

const clock: Clock = { now: () => Date.UTC(2026, 9, 7, 9) };
let counter = 0;
const ids: IdGenerator = { next: () => `id-${++counter}` };

const config = testConfig({
	auth: { local: true, oidc: true },
	oidc: {
		issuer: 'https://auth.example.test',
		clientId: 'stella',
		clientSecret: 'secret',
		redirectUri: 'https://stella.example.test/login/sso/callback',
		scopes: 'openid profile email groups',
		providerName: 'authelia',
		allowedGroups: ['family'],
		adminGroups: ['admins'],
		allowedEmails: [],
		jitProvision: true,
		linkByEmail: false,
		syncRoles: true,
		syncProfile: false,
		rpLogout: true
	}
});

let sqlite: Database;
let db: BunSQLiteDatabase<typeof schema>;

beforeEach(() => {
	counter = 0;
	({ sqlite, db } = testDb());
});

describe('createAuthServices', () => {
	it('wires accounts and sessions to the same database, one repository each', async () => {
		const auth = createAuthServices({ config, db, clock, ids });
		expect(auth.accountDeps.accounts).toBe(auth.accounts);

		expect(await auth.accounts.countUsers()).toBe(0);
		const admin = await registerFirstAdmin(auth.accountDeps, {
			householdName: 'Pollari',
			email: 'andy@example.test',
			name: 'Andy',
			password: 'correct horse battery',
			locale: 'en'
		});
		expect(await auth.accounts.countUsers()).toBe(1);

		const { token } = await createSession(auth.sessionDeps, admin.id);
		expect((await validateSessionToken(auth.sessionDeps, token))?.userId).toBe(admin.id);
	});

	it('starts every new account at the running version, whichever way it is made', async () => {
		const build = () => ({ version: '1.2.3', whatsNew: '' });
		const auth = createAuthServices({ config, db, clock, ids, build });
		const admin = await registerFirstAdmin(auth.accountDeps, {
			householdName: 'Pollari',
			email: 'andy@example.test',
			name: 'Andy',
			password: 'correct horse battery',
			locale: 'en'
		});
		const { token } = await createInvitation(auth.invitationDeps, admin);
		await acceptInvitation(auth.invitationDeps, token, {
			email: 'zoe@example.test',
			name: 'Zoe',
			password: 'correct horse battery',
			locale: 'de'
		});
		await auth.completeLoginDeps.identities.provision({
			issuer: 'iss',
			subject: 'nina',
			email: 'nina@example.test',
			name: 'Nina',
			role: 'member'
		});

		const seen = db
			.select({ name: schema.user.name, seen: schema.user.whatsNewSeen })
			.from(schema.user)
			.orderBy(schema.user.name)
			.all();
		expect(seen).toEqual([
			{ name: 'Andy', seen: '1.2.3' },
			{ name: 'Nina', seen: '1.2.3' },
			{ name: 'Zoe', seen: '1.2.3' }
		]);
	});

	it('hands the injected clock and ids to the token, import and OIDC use-cases', () => {
		const auth = createAuthServices({ config, db, clock, ids });
		expect(auth.apiTokenDeps.clock).toBe(clock);
		expect(auth.apiTokenDeps.ids).toBe(ids);
		expect(auth.apiImportDeps.clock).toBe(clock);
		expect(auth.apiImportDeps.ids).toBe(ids);
		expect(auth.completeLoginDeps.clock).toBe(clock);
	});

	it('hands the edges the sign-in methods the operator turned on', () => {
		const passwordsOff = { ...config, auth: { local: false, oidc: true } };
		expect(createAuthServices({ config: passwordsOff, db, clock, ids }).methods).toEqual({
			local: false,
			oidc: true
		});
	});

	it('reads the OIDC settings off the config', () => {
		const auth = createAuthServices({ config, db, clock, ids });
		expect(auth.authorizationRequestDeps.config).toEqual({
			clientId: 'stella',
			redirectUri: 'https://stella.example.test/login/sso/callback',
			scopes: 'openid profile email groups'
		});
		expect(auth.completeLoginDeps.policy).toEqual({
			allowedGroups: ['family'],
			adminGroups: ['admins'],
			allowedEmails: [],
			jitProvision: true,
			linkByEmail: false,
			syncRoles: true,
			syncProfile: false
		});
		expect(auth.rpLogoutDeps).toMatchObject({
			enabled: true,
			clientId: 'stella',
			postLogoutRedirectUri: `https://stella.example.test${SIGNED_OUT_PATH}`
		});
	});

	it('shares one OIDC provider between sign-in, its callback and sign-out', () => {
		const auth = createAuthServices({ config, db, clock, ids });
		expect(auth.authorizationRequestDeps.provider).toBe(auth.completeLoginDeps.provider);
		expect(auth.rpLogoutDeps.provider).toBe(auth.completeLoginDeps.provider);
	});

	it('keeps RP logout off while SSO itself is off', () => {
		const auth = createAuthServices({
			config: { ...config, auth: { local: true, oidc: false } },
			db,
			clock,
			ids
		});
		expect(auth.rpLogoutDeps.enabled).toBe(false);
	});
});

describe('createServices', () => {
	it('groups the auth context under `auth`', async () => {
		const services = createServices({
			// Nothing here touches a file: the media store is lazy on disk.
			config: {
				...config,
				immich: null,
				nextcloud: null,
				assistant: null,
				sessionSecret: 'a-session-secret',
				updateCheck: false,
				giftCurrency: 'CHF',
				productLookup: false,
				seedDemo: false,
				updateFeedUrl: '',
				mediaDir: '/nonexistent/stella-media'
			},
			db,
			sqlite,
			clock,
			ids,
			version: '1.0.0'
		});
		expect(await services.auth.accounts.countUsers()).toBe(0);
	});
});
