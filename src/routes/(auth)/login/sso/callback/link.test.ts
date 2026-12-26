import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import type { Database } from 'bun:sqlite';
import type { Cookies } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { signInLocally } from '#lib/server/auth/accounts.js';
import { issueRandomApiToken } from '#lib/server/auth/api-tokens.js';
import { authenticateCalendarLink, issueCalendarLink } from '#lib/server/auth/calendar-link.js';
import { SESSION_COOKIE, setOidcTransaction } from '#lib/server/auth/cookies.js';
import type { OidcClaims } from '#lib/server/auth/oidc/types.js';
import { resolveRequestIdentity } from '#lib/server/auth/request-identity.js';
import { createSession } from '#lib/server/auth/session.js';
import * as schema from '#lib/server/db/schema/index.js';
import { sequentialIds } from '#lib/server/domain/testing/index.js';
import { createAuthServices, type AuthServices } from '#lib/server/services/auth.js';
import { answerOf, formOf, MEMBER, routeEvent } from '#lib/server/testing/route-event.js';
import { testConfig } from '#lib/server/testing/test-config.js';
import { testDb } from '#lib/server/testing/test-db.js';
import { ACCOUNT_LINKED_COOKIE } from '../../../../(app)/account-linked';

// Linking by e-mail closes the account's old credentials (docs/dev/02 §2.1.2), over real SQLite; only the provider is a stand-in.
const { GET } = await import('./+server');
const { actions: login } = await import('../../+page.server');
const { actions: apiTokens } = await import('../../../../(app)/settings/api-tokens/+page.server');
const { actions: calendar } = await import('../../../../(app)/settings/calendar/+page.server');
const { GET: apiPeople } = await import('../../../../api/v1/people/+server');
const { GET: media } = await import('../../../../media/[id]/+server');

const NOW = Date.UTC(2026, 10, 3, 9);
const PASSWORD = 'correct horse battery';
const EMAIL = 'ada@example.test';
const ID_TOKEN = 'the-id-token';

let sqlite: Database;
let db: BunSQLiteDatabase<typeof schema>;
let auth: AuthServices;
let claims: OidcClaims;
let jar: Map<string, string>;
let infoLines: string[];
let errors: unknown[][];
let spies: { mockRestore(): void }[];
let old: { session: string; apiToken: string; calendar: string };

const cookies: Cookies = {
	get: (name) => jar.get(name),
	getAll: () => [...jar].map(([name, value]) => ({ name, value })),
	set: (name, value) => void jar.set(name, value),
	delete: (name) => void jar.delete(name),
	parse: () => {
		throw new Error('nothing here parses a cookie');
	},
	serialize: () => {
		throw new Error('nothing here serializes a cookie');
	}
};

async function giveCredentials(userId: string) {
	const { token: session, session: stored } = await createSession(auth.sessionDeps, userId);
	const requester = { userId, sessionId: stored.id };
	const { token: apiToken } = await issueRandomApiToken(auth.apiTokenDeps, requester, {
		name: 'script',
		lifetimeDays: 90,
		access: 'full'
	});
	const calendar = await issueCalendarLink(auth.apiTokenDeps, requester);
	return { session, apiToken, calendar };
}

function wire(overrides: { jitProvision?: boolean } = {}): AuthServices {
	const base = testConfig();
	const services = createAuthServices({
		config: testConfig({
			auth: { local: true, oidc: true },
			oidc: { ...base.oidc, linkByEmail: true, syncProfile: true, ...overrides }
		}),
		db,
		clock: { now: () => NOW },
		ids: sequentialIds()
	});
	return {
		...services,
		completeLoginDeps: {
			...services.completeLoginDeps,
			provider: {
				...services.completeLoginDeps.provider,
				exchangeCode: async () => ({ claims, idToken: ID_TOKEN })
			}
		}
	};
}

beforeEach(async () => {
	({ sqlite, db } = testDb());
	auth = wire();
	claims = {
		issuer: 'https://auth.example.test',
		subject: 'sub-ada',
		email: EMAIL,
		emailVerified: true,
		name: 'Ada',
		groups: []
	};
	db.insert(schema.household).values({ id: 'h', name: 'H' }).run();
	const passwordHash = await auth.accountDeps.hashPassword(PASSWORD);
	db.insert(schema.user)
		.values([
			{ id: 'u-ada', householdId: 'h', email: EMAIL, name: 'Old name', passwordHash },
			{ id: 'u-ben', householdId: 'h', email: 'ben@example.test', name: 'Ben', passwordHash }
		])
		.run();
	old = await giveCredentials('u-ada');
	await giveCredentials('u-ben');

	jar = new Map();
	infoLines = [];
	errors = [];
	spies = [
		spyOn(console, 'log').mockImplementation((line: unknown) => void infoLines.push(String(line))),
		spyOn(console, 'error').mockImplementation((...args: unknown[]) => void errors.push(args))
	];
});

afterEach(() => spies.forEach((spy) => spy.mockRestore()));

/** One trip back from the provider, in a browser with an empty jar; where it lands. */
async function signInWithSso(): Promise<string> {
	jar = new Map();
	setOidcTransaction(cookies, { state: 's', nonce: 'n', codeVerifier: 'v' });
	const event = routeEvent<Parameters<typeof GET>[0]>({
		services: { auth },
		user: null,
		url: '/login/sso/callback?code=c&state=s'
	});
	const answer = await answerOf(GET({ ...event, cookies }));
	if (answer.kind !== 'redirect') throw new Error(`the callback answered ${answer.kind}`);
	return answer.location;
}

/** Everything that signs `userId` in, as stored. */
const stored = (userId: string) => ({
	password: db
		.select({ hash: schema.user.passwordHash })
		.from(schema.user)
		.where(eq(schema.user.id, userId))
		.all()
		.map((row) => row.hash !== null)[0],
	sessions: db.select().from(schema.session).where(eq(schema.session.userId, userId)).all().length,
	apiTokens: db
		.select()
		.from(schema.apiToken)
		.where(and(eq(schema.apiToken.userId, userId), eq(schema.apiToken.scope, 'api')))
		.all().length,
	calendarLinks: db
		.select()
		.from(schema.apiToken)
		.where(and(eq(schema.apiToken.userId, userId), eq(schema.apiToken.scope, 'calendar')))
		.all().length,
	identities: db.select().from(schema.identity).where(eq(schema.identity.userId, userId)).all()
		.length
});

const UNTOUCHED = { password: true, sessions: 1, apiTokens: 1, calendarLinks: 1, identities: 0 };

const identify = (pathname: string, given: { cookie?: string | undefined; bearer?: string }) =>
	resolveRequestIdentity(
		{
			apiTokens: auth.apiTokenDeps,
			sessions: auth.sessionDeps,
			findUser: (id) => auth.accounts.findById(id)
		},
		{
			pathname,
			authorization: given.bearer ? `Bearer ${given.bearer}` : null,
			sessionToken: given.cookie
		}
	);

const linkLines = () => infoLines.filter((line) => line.includes('account linked'));

describe('the first SSO sign-in that links to an account by e-mail', () => {
	it('removes the password, sessions, API tokens and calendar link, and opens one SSO session', async () => {
		expect(await signInWithSso()).toBe('/');
		expect(stored('u-ada')).toEqual({
			password: false,
			sessions: 1,
			apiTokens: 0,
			calendarLinks: 0,
			identities: 1
		});
		const signedIn = await identify('/', { cookie: jar.get(SESSION_COOKIE) });
		expect(signedIn.user).toMatchObject({ id: 'u-ada', name: 'Ada' });
		expect(
			db
				.select({ idToken: schema.session.oidcIdToken })
				.from(schema.session)
				.where(eq(schema.session.userId, 'u-ada'))
				.all()
		).toEqual([{ idToken: ID_TOKEN }]);
		expect(db.select().from(schema.identity).all()).toMatchObject([
			{
				userId: 'u-ada',
				issuer: claims.issuer,
				subject: 'sub-ada',
				emailAtLink: EMAIL,
				lastLoginAt: NOW
			}
		]);
	});

	it("leaves another member's credentials alone", async () => {
		await signInWithSso();
		expect(stored('u-ben')).toEqual(UNTOUCHED);
	});

	it('refuses the old password from then on, which opened the account before', async () => {
		const signIn = () =>
			signInLocally(
				{ ...auth.accountDeps, sessions: auth.sessionDeps },
				{ email: EMAIL, password: PASSWORD }
			);
		expect((await signIn())?.session.userId).toBe('u-ada');
		await signInWithSso();
		expect(await signIn()).toBeNull();
	});

	it('answers 401 to the old session cookie and the old API token, and closes the old calendar link', async () => {
		expect((await identify('/media/p1', { cookie: old.session })).user?.id).toBe('u-ada');
		expect((await identify('/api/v1/people', { bearer: old.apiToken })).user?.id).toBe('u-ada');
		expect(await authenticateCalendarLink(auth.apiTokenDeps, old.calendar)).toBe('u-ada');

		await signInWithSso();

		const { user: byCookie } = await identify('/media/p1', { cookie: old.session });
		expect(
			await answerOf(
				media(routeEvent({ services: {}, user: byCookie, params: { id: 'p1' }, url: '/media/p1' }))
			)
		).toMatchObject({ kind: 'error', status: 401 });
		const { user: byToken } = await identify('/api/v1/people', { bearer: old.apiToken });
		const refused = await apiPeople(
			routeEvent({ services: {}, user: byToken, url: '/api/v1/people?q=a' })
		);
		expect(refused.status).toBe(401);
		expect(await authenticateCalendarLink(auth.apiTokenDeps, old.calendar)).toBeNull();
	});

	it('logs one line with the user id and the counts, without e-mail or token', async () => {
		await createSession(auth.sessionDeps, 'u-ada');
		await signInWithSso();
		expect(linkLines()).toEqual([
			'[info] sso account linked requestId=test-request userId=u-ada passwords=1 sessions=2 apiTokens=1 calendarLinks=1'
		]);
	});

	it('leaves the notice for the app shell', async () => {
		await signInWithSso();
		expect(jar.get(ACCOUNT_LINKED_COOKIE)).toBe('1');
	});

	it('links an account that held nothing without announcing a removal', async () => {
		db.update(schema.user).set({ passwordHash: null }).where(eq(schema.user.id, 'u-ada')).run();
		db.delete(schema.session).where(eq(schema.session.userId, 'u-ada')).run();
		db.delete(schema.apiToken).where(eq(schema.apiToken.userId, 'u-ada')).run();
		expect(await signInWithSso()).toBe('/');
		expect(jar.has(SESSION_COOKIE)).toBe(true);
		expect(jar.has(ACCOUNT_LINKED_COOKIE)).toBe(false);
		expect(linkLines()).toEqual([
			'[info] sso account linked requestId=test-request userId=u-ada passwords=0 sessions=0 apiTokens=0 calendarLinks=0'
		]);
	});
});

describe('a request already running when the account is linked', () => {
	const LINKED = { password: false, sessions: 1, apiTokens: 0, calendarLinks: 0, identities: 1 };
	const ada = { ...MEMBER, id: 'u-ada', householdId: 'h', email: EMAIL };
	const cookieJar = (session?: string) => {
		const own = new Map(session ? [[SESSION_COOKIE, session]] : []);
		return {
			own,
			cookies: {
				...cookies,
				get: (name: string) => own.get(name),
				set: (name: string, value: string) => void own.set(name, value)
			}
		};
	};

	/** The old password posted to the login page; `during` runs once it has been verified. */
	async function postPassword(during: () => Promise<unknown>) {
		const { own, cookies } = cookieJar();
		const accountDeps = {
			...auth.accountDeps,
			verifyPassword: async (hash: string, password: string) => {
				const ok = await auth.accountDeps.verifyPassword(hash, password);
				await during();
				return ok;
			}
		};
		const event = routeEvent<Parameters<NonNullable<typeof login.default>>[0]>({
			services: { auth: { ...auth, accountDeps } },
			user: null,
			url: '/login',
			form: formOf({ email: EMAIL, password: PASSWORD })
		});
		const answer = await answerOf(
			login.default!({ ...event, cookies, getClientAddress: () => '10.0.0.1' })
		);
		return { answer, own };
	}

	it('opens no session for the old password', async () => {
		const before = await postPassword(async () => {});
		expect(before.answer).toMatchObject({ kind: 'redirect', location: '/' });
		expect(before.own.has(SESSION_COOKIE)).toBe(true);

		const { answer, own } = await postPassword(signInWithSso);
		expect(answer).toMatchObject({ kind: 'fail', status: 400 });
		expect(own.has(SESSION_COOKIE)).toBe(false);
		expect(stored('u-ada')).toEqual(LINKED);
	});

	/** A form of the old session; `during` runs after the request was let in, before its form is read. */
	async function postToken(during: () => Promise<unknown>) {
		const event = routeEvent<Parameters<NonNullable<typeof apiTokens.create>>[0]>({
			services: { auth },
			user: ada,
			url: '/settings/api-tokens',
			form: formOf({ name: 'late', lifetimeDays: '365', access: 'full' })
		});
		const { request } = event;
		const form = await request.formData();
		request.formData = async () => {
			await during();
			return form;
		};
		return answerOf(apiTokens.create!({ ...event, cookies: cookieJar(old.session).cookies }));
	}

	it('makes no API token for the old session', async () => {
		expect(await postToken(async () => {})).toMatchObject({ kind: 'data' });
		expect(stored('u-ada').apiTokens).toBe(2);

		expect(await postToken(signInWithSso)).toEqual({
			kind: 'redirect',
			status: 303,
			location: '/login'
		});
		expect(stored('u-ada')).toEqual(LINKED);
	});

	it('makes no calendar link for the old session', async () => {
		const post = () => {
			const event = routeEvent<Parameters<NonNullable<typeof calendar.create>>[0]>({
				services: { auth },
				user: ada,
				url: '/settings/calendar',
				form: formOf({})
			});
			return answerOf(calendar.create!({ ...event, cookies: cookieJar(old.session).cookies }));
		};
		expect(await post()).toMatchObject({ kind: 'data' });

		await signInWithSso();
		expect(await post()).toEqual({ kind: 'redirect', status: 303, location: '/login' });
		expect(stored('u-ada')).toEqual(LINKED);
	});
});

describe('an SSO sign-in that links nothing', () => {
	it('removes nothing the second time, not even a token made since', async () => {
		await signInWithSso();
		await giveCredentials('u-ada');
		expect(await signInWithSso()).toBe('/');
		expect(stored('u-ada')).toEqual({
			password: false,
			// The first SSO session, the one made since, and this sign-in's own.
			sessions: 3,
			apiTokens: 1,
			calendarLinks: 1,
			identities: 1
		});
		expect(jar.has(ACCOUNT_LINKED_COOKIE)).toBe(false);
		expect(linkLines()).toHaveLength(1);
	});

	it('keeps the password of an account whose identity is already known', async () => {
		db.insert(schema.identity)
			.values({
				id: 'i-ada',
				userId: 'u-ada',
				provider: 'authelia',
				issuer: claims.issuer,
				subject: claims.subject
			})
			.run();
		expect(await signInWithSso()).toBe('/');
		expect(stored('u-ada')).toEqual({ ...UNTOUCHED, sessions: 2, identities: 1 });
	});

	it('provisions a newcomer and touches nobody', async () => {
		auth = wire({ jitProvision: true });
		claims = { ...claims, subject: 'sub-new', email: 'new@example.test' };
		expect(await signInWithSso()).toBe('/');
		expect(stored('u-ada')).toEqual(UNTOUCHED);
		expect(stored('u-ben')).toEqual(UNTOUCHED);
		expect(jar.has(ACCOUNT_LINKED_COOKIE)).toBe(false);
		expect(linkLines()).toEqual([]);
	});

	it('turns a removed member away with their password kept and nobody linked', async () => {
		db.update(schema.user).set({ removedAt: NOW }).where(eq(schema.user.id, 'u-ada')).run();
		expect(await signInWithSso()).toBe('/login?error=removed');
		expect(stored('u-ada')).toEqual(UNTOUCHED);
		expect(jar.has(SESSION_COOKIE)).toBe(false);
	});
});

describe('a link that fails in the middle', () => {
	const steps = {
		'storing the identity': 'BEFORE INSERT ON identity',
		'clearing the password': 'BEFORE UPDATE OF password_hash ON user',
		'deleting the sessions': 'BEFORE DELETE ON session',
		'deleting the tokens': 'BEFORE DELETE ON api_token',
		'syncing the profile': 'BEFORE UPDATE OF name ON user',
		'opening the new session': 'BEFORE INSERT ON session'
	};
	for (const [step, when] of Object.entries(steps)) {
		it(`links nothing and signs nobody in when ${step} fails`, async () => {
			sqlite.exec(`CREATE TRIGGER broken ${when} BEGIN SELECT RAISE(ABORT, 'broken step'); END`);
			expect(await signInWithSso()).toBe('/login?error=sso');
			expect(stored('u-ada')).toEqual(UNTOUCHED);
			expect((await identify('/', { cookie: old.session })).user?.name).toBe('Old name');
			expect(jar.has(SESSION_COOKIE)).toBe(false);
			expect(jar.has(ACCOUNT_LINKED_COOKIE)).toBe(false);
			expect(linkLines()).toEqual([]);

			expect(errors).toHaveLength(1);
			const said = errors
				.flat()
				.map((part) => Bun.inspect(part))
				.join(' ');
			expect(said).toContain('test-request');
			expect(said).toContain('broken step');
			for (const secret of [ID_TOKEN, EMAIL, '$argon2']) expect(said).not.toContain(secret);
		});
	}
});
