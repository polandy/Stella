import { describe, expect, it } from 'bun:test';
import type { Cookies } from '@sveltejs/kit';
import { clearSessionCookie, SESSION_COOKIE, setSessionCookie } from './cookies';

interface Call {
	name: string;
	value?: string;
	options: Record<string, unknown>;
}

function recorder() {
	const calls: Call[] = [];
	const cookies = {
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

describe('clearSessionCookie', () => {
	it('deletes the cookie at the path it was set on', () => {
		const { cookies, calls } = recorder();
		clearSessionCookie(cookies);
		expect(calls).toEqual([{ name: SESSION_COOKIE, options: { path: '/' } }]);
	});
});
