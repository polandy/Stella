import { beforeEach, describe, expect, it } from 'bun:test';
import type { ApiTokenDeps, ApiTokenRecord, ApiTokenRepository } from './api-tokens';
import {
	authenticateCalendarLink,
	CALENDAR_PATH_PREFIX,
	calendarLinkOf,
	issueCalendarLink,
	revokeCalendarLink
} from './calendar-link';
import { hashSessionToken } from './tokens';

// A member's `/cal/<secret>.ics` secret (docs/dev/02 §2.13.4): hashed, one per member, never opening anything else; the repository is an in-memory fake, the real one is `api-token-repository.test.ts`.

const NOW = 1_700_000_000_000;

let rows: ApiTokenRecord[];
let touched: { id: string; at: number }[];
let now: number;
let deps: ApiTokenDeps;

const as = (userId: string) => ({ userId, sessionId: `session-of-${userId}` });

beforeEach(() => {
	rows = [];
	touched = [];
	now = NOW;
	let seq = 0;
	const tokens: ApiTokenRepository = {
		async insert(record, sessionId) {
			if (sessionId !== `session-of-${record.userId}`) return false;
			rows.push(record);
			return true;
		},
		async findByHash(hash) {
			return rows.find((r) => r.tokenHash === hash) ?? null;
		},
		async listForUser(userId, scope) {
			return rows.filter((r) => r.userId === userId && r.scope === scope);
		},
		async deleteForUser() {
			throw new Error('a calendar link is never deleted by id');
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
		ids: { next: () => `cal-${++seq}` },
		generateSecret: () => 'abc'
	};
});

describe('CALENDAR_PATH_PREFIX', () => {
	it('is the only place feeds live', () => {
		expect(CALENDAR_PATH_PREFIX).toBe('/cal/');
	});
});

describe('issueCalendarLink', () => {
	it('hands back the secret once and stores only its hash, with no last day', async () => {
		const secret = await issueCalendarLink(deps, as('user-1'));
		expect(secret).toBe('stellacal_abc');
		expect(rows).toEqual([
			{
				id: 'cal-1',
				userId: 'user-1',
				name: 'Calendar',
				tokenHash: hashSessionToken('stellacal_abc'),
				scope: 'calendar',
				access: 'read',
				createdAt: NOW,
				expiresAt: null,
				lastUsedAt: null
			}
		]);
		expect(JSON.stringify(rows)).not.toContain('stellacal_abc');
	});

	it('replaces the member’s earlier link and leaves other members’ alone', async () => {
		await issueCalendarLink(deps, as('user-2'));
		const first = await issueCalendarLink({ ...deps, generateSecret: () => 'one' }, as('user-1'));
		const second = await issueCalendarLink({ ...deps, generateSecret: () => 'two' }, as('user-1'));

		expect(rows.map((r) => r.userId).sort()).toEqual(['user-1', 'user-2']);
		expect(await authenticateCalendarLink(deps, first)).toBeNull();
		expect(await authenticateCalendarLink(deps, second)).toBe('user-1');
	});
});

describe('calendarLinkOf', () => {
	it('is null for a member with no link', async () => {
		expect(await calendarLinkOf(deps, 'user-1')).toBeNull();
	});

	it('summarises the link without its secret, and reads another member’s as none', async () => {
		await issueCalendarLink(deps, as('user-1'));
		expect(await calendarLinkOf(deps, 'user-1')).toEqual({ createdAt: NOW, lastUsedAt: null });
		expect(await calendarLinkOf(deps, 'user-2')).toBeNull();
	});

	it('shows when the feed was last read', async () => {
		const secret = await issueCalendarLink(deps, as('user-1'));
		rows[0] = { ...rows[0]!, lastUsedAt: NOW + 5 };
		expect(secret).toBeTruthy();
		expect(await calendarLinkOf(deps, 'user-1')).toEqual({ createdAt: NOW, lastUsedAt: NOW + 5 });
	});
});

describe('revokeCalendarLink', () => {
	it('withdraws the link at once, so its secret opens nothing', async () => {
		const secret = await issueCalendarLink(deps, as('user-1'));
		expect(await authenticateCalendarLink(deps, secret)).toBe('user-1');
		expect(await revokeCalendarLink(deps, 'user-1')).toBe(true);
		expect(await authenticateCalendarLink(deps, secret)).toBeNull();
	});

	it('says false when there was none, and keeps other members’ links', async () => {
		await issueCalendarLink(deps, as('user-2'));
		expect(await revokeCalendarLink(deps, 'user-1')).toBe(false);
		expect(rows).toHaveLength(1);
	});
});

describe('authenticateCalendarLink', () => {
	it('names the member and stamps the read with the clock', async () => {
		const secret = await issueCalendarLink(deps, as('user-1'));
		now = NOW + 1000;
		expect(await authenticateCalendarLink(deps, secret)).toBe('user-1');
		expect(touched).toEqual([{ id: 'cal-1', at: NOW + 1000 }]);
	});

	it('refuses a secret without the calendar prefix before looking anything up', async () => {
		await issueCalendarLink(deps, as('user-1'));
		expect(await authenticateCalendarLink(deps, 'abc')).toBeNull();
		expect(await authenticateCalendarLink(deps, '')).toBeNull();
		expect(touched).toEqual([]);
	});

	it('refuses an unknown secret without stamping anything', async () => {
		await issueCalendarLink(deps, as('user-1'));
		expect(await authenticateCalendarLink(deps, 'stellacal_other')).toBeNull();
		expect(touched).toEqual([]);
	});

	it('is not opened by an API token that happens to carry the prefix', async () => {
		const token = 'stellacal_sneaky';
		rows.push({
			id: 'api-1',
			userId: 'user-1',
			name: 'import',
			tokenHash: hashSessionToken(token),
			scope: 'api',
			access: 'full',
			createdAt: NOW,
			expiresAt: null,
			lastUsedAt: null
		});
		expect(await authenticateCalendarLink(deps, token)).toBeNull();
		expect(touched).toEqual([]);
	});
});
