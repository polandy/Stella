import { beforeEach, describe, expect, it } from 'bun:test';
import {
	authenticateApiToken,
	bearerTokenOf,
	EmptyApiTokenNameError,
	issueRandomApiToken,
	listApiTokens,
	mayWrite,
	revokeApiToken,
	type ApiTokenDeps,
	type ApiTokenRecord,
	type ApiTokenRepository
} from './api-tokens';
import { hashSessionToken } from './tokens';

// Shown once, stored as a hash, lapsing on its day, withdrawable any time (docs/dev/02 §2.16.1); the repository is an in-memory fake.

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_700_000_000_000;

let rows: ApiTokenRecord[];
let touched: { id: string; at: number }[];
let lookups: number;
let now: number;
let deps: ApiTokenDeps;

const as = (userId: string) => ({ userId, sessionId: `session-of-${userId}` });

beforeEach(() => {
	rows = [];
	touched = [];
	lookups = 0;
	now = NOW;
	let seq = 0;
	const tokens: ApiTokenRepository = {
		async insert(record, sessionId) {
			if (sessionId !== `session-of-${record.userId}`) return false;
			rows.push(record);
			return true;
		},
		async findByHash(hash) {
			lookups++;
			return rows.find((r) => r.tokenHash === hash) ?? null;
		},
		async listForUser(userId, scope) {
			return rows.filter((r) => r.userId === userId && r.scope === scope);
		},
		async deleteForUser(userId, scope, id) {
			const before = rows.length;
			rows = rows.filter((r) => !(r.userId === userId && r.scope === scope && r.id === id));
			return rows.length < before;
		},
		async deleteScopeForUser(userId, scope) {
			const before = rows.length;
			rows = rows.filter((r) => !(r.userId === userId && r.scope === scope));
			return rows.length < before;
		},
		async replaceForUser(record, sessionId) {
			if (sessionId !== `session-of-${record.userId}`) return false;
			rows = rows.filter((r) => !(r.userId === record.userId && r.scope === record.scope));
			rows.push(record);
			return true;
		},
		async touch(id, at) {
			touched.push({ id, at });
		}
	};
	deps = {
		tokens,
		clock: { now: () => now },
		ids: { next: () => `tok-${++seq}` },
		generateSecret: () => 'secret1'
	};
});

describe('issueRandomApiToken', () => {
	it('hands back the token once and keeps only its hash', async () => {
		const { token } = await issueRandomApiToken(deps, as('user-1'), {
			name: ' import script ',
			lifetimeDays: 90,
			access: 'full'
		});
		expect(token).toBe('stella_secret1');
		expect(rows).toEqual([
			{
				id: 'tok-1',
				userId: 'user-1',
				name: 'import script',
				scope: 'api',
				access: 'full',
				tokenHash: hashSessionToken(token),
				createdAt: NOW,
				expiresAt: NOW + 90 * DAY,
				lastUsedAt: null
			}
		]);
	});

	it('keeps a read-only token read-only, and says so when it signs in', async () => {
		const { token } = await issueRandomApiToken(deps, as('user-1'), {
			name: 'chat client',
			lifetimeDays: 30,
			access: 'read'
		});
		expect(rows.map((r) => r.access)).toEqual(['read']);
		expect(await authenticateApiToken(deps, token)).toEqual({ userId: 'user-1', access: 'read' });
		expect((await listApiTokens(deps, 'user-1')).map((t) => t.access)).toEqual(['read']);
	});

	it('refuses a token without a name, so the list can say what each one is for', async () => {
		await expect(
			issueRandomApiToken(deps, as('user-1'), { name: '  ', lifetimeDays: 30, access: 'full' })
		).rejects.toBeInstanceOf(EmptyApiTokenNameError);
		expect(rows).toEqual([]);
	});
});

describe('authenticateApiToken', () => {
	it('resolves a live token to its member and notes when it was used', async () => {
		const { token } = await issueRandomApiToken(deps, as('user-1'), {
			name: 'script',
			lifetimeDays: 30,
			access: 'full'
		});
		now = NOW + DAY;
		expect(await authenticateApiToken(deps, token)).toEqual({ userId: 'user-1', access: 'full' });
		expect(touched).toEqual([{ id: 'tok-1', at: NOW + DAY }]);
	});

	it('refuses a token past its day, and one it never issued', async () => {
		const { token } = await issueRandomApiToken(deps, as('user-1'), {
			name: 'script',
			lifetimeDays: 30,
			access: 'full'
		});
		now = NOW + 30 * DAY;
		expect(await authenticateApiToken(deps, token)).toBeNull();
		expect(await authenticateApiToken(deps, 'stella_forged')).toBeNull();
		expect(touched).toEqual([]);
	});

	it('does not look up anything that is not shaped like a Stella token', async () => {
		const { token } = await issueRandomApiToken(deps, as('user-1'), {
			name: 'script',
			lifetimeDays: 30,
			access: 'full'
		});
		expect(await authenticateApiToken(deps, token.slice('stella_'.length))).toBeNull();
		expect(await authenticateApiToken(deps, 'a-session-cookie-value')).toBeNull();
		expect(lookups).toBe(0);
	});
});

describe('listing and revoking', () => {
	it('lists a member’s own tokens without their hashes', async () => {
		await issueRandomApiToken(deps, as('user-1'), {
			name: 'mine',
			lifetimeDays: 30,
			access: 'full'
		});
		await issueRandomApiToken(deps, as('user-2'), {
			name: 'theirs',
			lifetimeDays: 30,
			access: 'full'
		});
		expect(await listApiTokens(deps, 'user-1')).toEqual([
			{
				id: 'tok-1',
				name: 'mine',
				access: 'full',
				createdAt: NOW,
				expiresAt: NOW + 30 * DAY,
				lastUsedAt: null
			}
		]);
	});

	it('withdraws a token so it no longer signs anything in, and only its owner can', async () => {
		const { token } = await issueRandomApiToken(deps, as('user-1'), {
			name: 'script',
			lifetimeDays: 30,
			access: 'full'
		});
		expect(await revokeApiToken(deps, 'user-2', 'tok-1')).toBe(false);
		expect((await authenticateApiToken(deps, token))?.userId).toBe('user-1');
		expect(await revokeApiToken(deps, 'user-1', 'tok-1')).toBe(true);
		expect(await authenticateApiToken(deps, token)).toBeNull();
	});
});

describe('bearerTokenOf', () => {
	it('reads the token out of an Authorization header', () => {
		expect(bearerTokenOf('Bearer stella_abc')).toBe('stella_abc');
		expect(bearerTokenOf('bearer   stella_abc ')).toBe('stella_abc');
	});

	it('finds none in a missing header or another scheme', () => {
		expect(bearerTokenOf(null)).toBeNull();
		expect(bearerTokenOf('Basic dXNlcjpwYXNz')).toBeNull();
		expect(bearerTokenOf('Bearer ')).toBeNull();
	});
});

describe('mayWrite', () => {
	it('lets only a full token write', () => {
		expect(mayWrite('full')).toBe(true);
		expect(mayWrite('read')).toBe(false);
		expect(mayWrite(null)).toBe(false);
		expect(mayWrite(undefined)).toBe(false);
	});
});
