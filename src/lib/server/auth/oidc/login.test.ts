import { beforeEach, describe, expect, it } from 'bun:test';
import type { Clock } from '../../clock';
import { completeOidcLogin, type IdentityStore, type OidcProvider } from './login';
import type { SessionRecord } from '../session';
import { SESSION_DURATION_MS } from '../session-policy';
import { hashSessionToken } from '../tokens';
import type { ClosedCredentials, OidcClaims, OidcPolicy } from './types';

const claims: OidcClaims = {
	issuer: 'https://auth.example.home',
	subject: 'sub-1',
	email: 'andy@example.test',
	emailVerified: true,
	name: 'Andy',
	groups: ['stella-users', 'stella-admins']
};

const policy: OidcPolicy = {
	allowedGroups: ['stella-users'],
	adminGroups: ['stella-admins'],
	allowedEmails: [],
	jitProvision: true,
	linkByEmail: true,
	syncRoles: true,
	syncProfile: true
};

const clock: Clock = { now: () => 1_700_000_000_000 };

const ID_TOKEN = 'header.payload.signature';

const CLOSED: ClosedCredentials = { passwords: 1, sessions: 2, apiTokens: 0, calendarLinks: 0 };

function fakeProvider(resolved: OidcClaims): OidcProvider {
	return {
		authorizationEndpoint: async () => 'https://auth.example.home/authorize',
		endSessionEndpoint: async () => 'https://auth.example.home/logout',
		exchangeCode: async () => ({ claims: resolved, idToken: ID_TOKEN })
	};
}

function fakeStore(
	seed: Partial<Record<'bySub' | 'byEmail', string>> & { removed?: boolean } = {}
) {
	const calls: string[] = [];
	const linked: Parameters<IdentityStore['link']>[] = [];
	const known = (id: string | undefined) => (id ? { id, removed: seed.removed ?? false } : null);
	const store: IdentityStore = {
		findUserByIssuerSubject: async () => known(seed.bySub),
		findUserByEmail: async () => known(seed.byEmail),
		provision: async () => {
			calls.push('provision');
			return 'new-user';
		},
		link: async (...args) => {
			calls.push('link');
			linked.push(args);
			return CLOSED;
		},
		updateRoleAndProfile: async () => {
			calls.push('update');
		},
		touchIdentity: async () => {
			calls.push('touch');
		}
	};
	return { store, calls, linked };
}

let opened: SessionRecord[];
beforeEach(() => (opened = []));

const deps = (provider: OidcProvider, identities: IdentityStore) => ({
	provider,
	identities,
	policy,
	clock,
	sessions: {
		sessions: {
			create: async (session: SessionRecord) => void opened.push(session),
			findById: async () => null,
			createForPassword: async () => false,
			updateExpiry: async () => {},
			delete: async () => {}
		},
		clock,
		generateToken: () => 'raw-token'
	}
});

describe('completeOidcLogin', () => {
	it('denies a user who fails the authorization gate, touching nothing', async () => {
		const f = fakeStore();
		const result = await completeOidcLogin(
			deps(fakeProvider({ ...claims, groups: ['other'] }), f.store),
			{ code: 'c', codeVerifier: 'v', expectedNonce: 'n' }
		);
		expect(result).toEqual({ ok: false, reason: 'not-authorized' });
		expect(f.calls).toEqual([]);
	});

	it('turns away a removed member, syncing and touching nothing', async () => {
		const f = fakeStore({ bySub: 'user-9', removed: true });
		const result = await completeOidcLogin(deps(fakeProvider(claims), f.store), {
			code: 'c',
			codeVerifier: 'v',
			expectedNonce: 'n'
		});
		expect(result).toEqual({ ok: false, reason: 'removed' });
		expect(f.calls).toEqual([]);
	});

	it('JIT-provisions a new user when nothing matches', async () => {
		const f = fakeStore();
		const result = await completeOidcLogin(deps(fakeProvider(claims), f.store), {
			code: 'c',
			codeVerifier: 'v',
			expectedNonce: 'n'
		});
		expect(result).toMatchObject({
			ok: true,
			userId: 'new-user',
			token: 'raw-token',
			closed: null
		});
		expect(opened).toMatchObject([{ userId: 'new-user', oidcIdToken: ID_TOKEN }]);
		expect(f.calls).toContain('provision');
	});

	it('reuses and refreshes an existing linked identity', async () => {
		const f = fakeStore({ bySub: 'user-9' });
		const result = await completeOidcLogin(deps(fakeProvider(claims), f.store), {
			code: 'c',
			codeVerifier: 'v',
			expectedNonce: 'n'
		});
		expect(result).toMatchObject({ ok: true, userId: 'user-9', token: 'raw-token', closed: null });
		expect(opened).toMatchObject([{ userId: 'user-9', oidcIdToken: ID_TOKEN }]);
		expect(f.calls).toEqual(['update', 'touch']);
	});

	it('links to an existing user by verified email on first login', async () => {
		const f = fakeStore({ byEmail: 'user-3' });
		const result = await completeOidcLogin(deps(fakeProvider(claims), f.store), {
			code: 'c',
			codeVerifier: 'v',
			expectedNonce: 'n'
		});
		expect(result).toMatchObject({
			ok: true,
			userId: 'user-3',
			token: 'raw-token',
			closed: CLOSED
		});
		expect(f.calls).toEqual(['link']);
		// The store writes the session with the link, so it is not opened a second time.
		expect(opened).toEqual([]);
		expect(f.linked).toEqual([
			[
				'user-3',
				{
					issuer: claims.issuer,
					subject: claims.subject,
					email: claims.email,
					role: 'admin',
					profile: { name: 'Andy', email: 'andy@example.test' },
					at: clock.now(),
					session: {
						id: hashSessionToken('raw-token'),
						userId: 'user-3',
						expiresAt: clock.now() + SESSION_DURATION_MS,
						oidcIdToken: ID_TOKEN
					}
				}
			]
		]);
	});
});
