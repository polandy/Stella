import { describe, expect, it } from 'bun:test';
import type { Cookies } from '@sveltejs/kit';
import {
	announceAccountLinked,
	clearSessionCookie,
	renewSessionCookie,
	requestSessionId,
	SESSION_COOKIE,
	setSessionCookie
} from './cookies';
import { hashSessionToken } from './tokens';

interface Call {
	name: string;
	value?: string;
	options: Record<string, unknown>;
}

function recorder(jar: Record<string, string> = {}) {
	const calls: Call[] = [];
	const cookies = {
		get: (name: string) => jar[name],
		set: (name: string, value: string, options: Record<string, unknown>) =>
			void calls.push({ name, value, options }),
		delete: (name: string, options: Record<string, unknown>) => void calls.push({ name, options })
	} as unknown as Cookies;
	return { cookies, calls };
}

describe('setSessionCookie', () => {
	it('sets the token httpOnly, SameSite=Lax, site-wide and expiring with the session', () => {
		const { cookies, calls } = recorder();
		const expiresAt = 1_800_000_000_000;
		setSessionCookie(cookies, 'tok', expiresAt);
		expect(calls).toEqual([
			{
				name: SESSION_COOKIE,
				value: 'tok',
				options: {
					path: '/',
					httpOnly: true,
					sameSite: 'lax',
					secure: false,
					expires: new Date(expiresAt)
				}
			}
		]);
	});

	it('moves the expiry when set again for a session slid forward', () => {
		const { cookies, calls } = recorder();
		setSessionCookie(cookies, 'tok', 1_000);
		setSessionCookie(cookies, 'tok', 5_000);
		expect(calls.map((c) => c.options.expires)).toEqual([new Date(1_000), new Date(5_000)]);
	});
});

describe('announceAccountLinked', () => {
	it('leaves a readable flag for ten minutes that names nobody', () => {
		const { cookies, calls } = recorder();
		announceAccountLinked(cookies);
		expect(calls).toEqual([
			{
				name: 'stella_account_linked',
				value: '1',
				options: { path: '/', httpOnly: false, sameSite: 'lax', secure: false, maxAge: 600 }
			}
		]);
	});
});

describe('clearSessionCookie', () => {
	it('deletes the cookie at the path it was set on', () => {
		const { cookies, calls } = recorder();
		clearSessionCookie(cookies);
		expect(calls).toEqual([{ name: SESSION_COOKIE, options: { path: '/' } }]);
	});
});

describe('requestSessionId', () => {
	it('is the stored id of the cookie’s token, and empty without a cookie', () => {
		expect(requestSessionId(recorder({ [SESSION_COOKIE]: 'tok' }).cookies)).toBe(
			hashSessionToken('tok')
		);
		expect(requestSessionId(recorder().cookies)).toBe('');
	});
});

describe('renewSessionCookie', () => {
	it('sets the same token again with the new expiry when the session slid forward', () => {
		const { cookies, calls } = recorder({ [SESSION_COOKIE]: 'tok' });
		renewSessionCookie(cookies, { expiresAt: 9_000 });
		expect(calls).toHaveLength(1);
		expect(calls[0]).toMatchObject({
			name: SESSION_COOKIE,
			value: 'tok',
			options: { expires: new Date(9_000) }
		});
	});

	it('leaves the cookie alone when the session did not slide', () => {
		const { cookies, calls } = recorder({ [SESSION_COOKIE]: 'tok' });
		renewSessionCookie(cookies, null);
		expect(calls).toEqual([]);
	});

	it('sets nothing when the request carried no cookie', () => {
		const { cookies, calls } = recorder();
		renewSessionCookie(cookies, { expiresAt: 9_000 });
		expect(calls).toEqual([]);
	});
});
