import { beforeEach, describe, expect, it } from 'bun:test';
import type { AuthUser } from './accounts';
import { issueRandomApiToken, type ApiAccess, type ApiTokenRecord } from './api-tokens';
import { resolveRequestIdentity, type RequestIdentityDeps } from './request-identity';
import { createSession, type SessionRecord } from './session';
import { SESSION_DURATION_MS } from './session-policy';

// Each refusal is paired with the same credential accepted on its own side, so a case cannot pass because nothing signs in.

const NOW = 1_700_000_000_000;
const ANNA: AuthUser = {
	id: 'user-anna',
	householdId: 'h',
	email: 'anna@example.test',
	name: 'Anna',
	role: 'member',
	locale: null,
	selfContactId: null,
	blurPrivate: true
};

let deps: RequestIdentityDeps;
let tokens: ApiTokenRecord[];
let sessions: SessionRecord[];

beforeEach(() => {
	tokens = [];
	sessions = [];
	let seq = 0;
	deps = {
		apiTokens: {
			tokens: {
				insert: async (r) => tokens.push(r) > 0,
				findByHash: async (hash) => tokens.find((t) => t.tokenHash === hash) ?? null,
				listForUser: async () => tokens,
				deleteForUser: async () => false,
				deleteScopeForUser: async () => false,
				replaceForUser: async () => false,
				touch: async () => {}
			},
			clock: { now: () => NOW },
			ids: { next: () => `tok-${++seq}` }
		},
		sessions: {
			sessions: {
				create: async (s) => void sessions.push(s),
				createForPassword: async () => false,
				findById: async (id) => sessions.find((s) => s.id === id) ?? null,
				updateExpiry: async () => {},
				delete: async (id) => void (sessions = sessions.filter((s) => s.id !== id))
			},
			clock: { now: () => NOW }
		},
		findUser: async (id) => (id === ANNA.id ? ANNA : null)
	};
});

const randomApiToken = async (access: ApiAccess = 'full') =>
	(
		await issueRandomApiToken(
			deps.apiTokens,
			{ userId: ANNA.id, sessionId: 's' },
			{ name: 'script', lifetimeDays: 30, access }
		)
	).token;
const sessionToken = async () => (await createSession(deps.sessions, ANNA.id)).token;

describe('resolveRequestIdentity', () => {
	it('signs an API request in by its bearer token', async () => {
		const token = await randomApiToken();
		expect(
			await resolveRequestIdentity(deps, {
				pathname: '/api/v1/people',
				authorization: `Bearer ${token}`,
				sessionToken: undefined
			})
		).toEqual({
			user: ANNA,
			apiAccess: 'full',
			viaApi: true,
			staleSessionCookie: false,
			refreshedSession: null
		});
	});

	it('says what a read-only token may do, so the edge can refuse its writes', async () => {
		const token = await randomApiToken('read');
		const identity = await resolveRequestIdentity(deps, {
			pathname: '/api/v1/mcp',
			authorization: `Bearer ${token}`,
			sessionToken: undefined
		});
		expect(identity.user).toEqual(ANNA);
		expect(identity.apiAccess).toBe('read');
	});

	it('does not let a session cookie sign an API request in', async () => {
		const cookie = await sessionToken();
		const onApi = await resolveRequestIdentity(deps, {
			pathname: '/api/v1/import',
			authorization: null,
			sessionToken: cookie
		});
		const onPage = await resolveRequestIdentity(deps, {
			pathname: '/settings',
			authorization: null,
			sessionToken: cookie
		});
		expect(onApi.user).toBeNull();
		expect(onPage.user).toEqual(ANNA);
	});

	it('does not let an API token open a page', async () => {
		const token = await randomApiToken();
		const onPage = await resolveRequestIdentity(deps, {
			pathname: '/settings',
			authorization: `Bearer ${token}`,
			sessionToken: undefined
		});
		const onApi = await resolveRequestIdentity(deps, {
			pathname: '/api/v1/people',
			authorization: `Bearer ${token}`,
			sessionToken: undefined
		});
		expect(onPage).toEqual({
			user: null,
			apiAccess: null,
			viaApi: false,
			staleSessionCookie: false,
			refreshedSession: null
		});
		expect(onApi.user).toEqual(ANNA);
	});

	it('asks for a cookie that no longer signs anyone in to be cleared, on a page only', async () => {
		const unknown = { authorization: null, sessionToken: 'no-such-session' };
		expect(await resolveRequestIdentity(deps, { pathname: '/', ...unknown })).toEqual({
			user: null,
			apiAccess: null,
			viaApi: false,
			staleSessionCookie: true,
			refreshedSession: null
		});
		expect(await resolveRequestIdentity(deps, { pathname: '/api/v1/people', ...unknown })).toEqual({
			user: null,
			apiAccess: null,
			viaApi: true,
			staleSessionCookie: false,
			refreshedSession: null
		});
	});

	it('signs nobody in whose member is gone', async () => {
		const token = await randomApiToken();
		const cookie = await sessionToken();
		deps.findUser = async () => null;
		expect(
			(
				await resolveRequestIdentity(deps, {
					pathname: '/api/v1/people',
					authorization: `Bearer ${token}`,
					sessionToken: undefined
				})
			).user
		).toBeNull();
		expect(
			await resolveRequestIdentity(deps, {
				pathname: '/',
				authorization: null,
				sessionToken: cookie
			})
		).toEqual({
			user: null,
			apiAccess: null,
			viaApi: false,
			staleSessionCookie: true,
			refreshedSession: null
		});
	});

	it('reports a session slid forward so the cookie can follow, and none that is still fresh', async () => {
		const cookie = await sessionToken();
		const page = { pathname: '/', authorization: null, sessionToken: cookie };
		expect((await resolveRequestIdentity(deps, page)).refreshedSession).toBeNull();

		const later = NOW + SESSION_DURATION_MS * 0.6;
		deps.sessions.clock = { now: () => later };
		expect((await resolveRequestIdentity(deps, page)).refreshedSession).toEqual({
			expiresAt: later + SESSION_DURATION_MS
		});
	});
});
