import type { Cookies } from '@sveltejs/kit';
import { LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE, type Locale } from '#lib/i18n/locales.js';
import { getConfig } from '#lib/server/config.js';
import {
	openOidcTransaction,
	sealOidcTransaction,
	type OidcTransaction
} from './oidc/transaction-cookie';
import { hashSessionToken } from './tokens';

// The cookie holds the raw session token: httpOnly, SameSite=Lax, Secure only over HTTPS (docs/dev/04 §4.7).

export const SESSION_COOKIE = 'stella_session';

// From the URL scheme, not NODE_ENV: browsers drop a Secure cookie over plain HTTP to a LAN IP, so login would fail silently.
function cookieSecure(): boolean {
	return getConfig().url.startsWith('https://');
}

export function setSessionCookie(cookies: Cookies, token: string, expiresAt: number): void {
	cookies.set(SESSION_COOKIE, token, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: cookieSecure(),
		expires: new Date(expiresAt)
	});
}

/** Sets the cookie again, token unchanged, when the request's session slid forward; a request without the cookie is left alone. */
export function renewSessionCookie(
	cookies: Cookies,
	refreshed: { expiresAt: number } | null
): void {
	const token = cookies.get(SESSION_COOKIE);
	if (refreshed && token) setSessionCookie(cookies, token, refreshed.expiresAt);
}

/** The id of the session this request came with; '' without a cookie, which matches none. */
export function requestSessionId(cookies: Cookies): string {
	const token = cookies.get(SESSION_COOKIE);
	return token ? hashSessionToken(token) : '';
}

export function clearSessionCookie(cookies: Cookies): void {
	cookies.delete(SESSION_COOKIE, { path: '/' });
}

// The OIDC transaction between redirect and callback, httpOnly and sealed with `SESSION_SECRET` (`oidc/transaction-cookie.ts`).

const OIDC_COOKIE = 'stella_oidc';

export type { OidcTransaction };

export function setOidcTransaction(cookies: Cookies, tx: OidcTransaction): void {
	cookies.set(OIDC_COOKIE, sealOidcTransaction(tx, getConfig().sessionSecret), {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: cookieSecure(),
		maxAge: 600
	});
}

export function readOidcTransaction(cookies: Cookies): OidcTransaction | null {
	const raw = cookies.get(OIDC_COOKIE);
	return raw ? openOidcTransaction(raw, getConfig().sessionSecret) : null;
}

export function clearOidcTransaction(cookies: Cookies): void {
	cookies.delete(OIDC_COOKIE, { path: '/' });
}

const ACCOUNT_LINKED_COOKIE = 'stella_account_linked';

/** Tells the app shell once that linking removed the old credentials (docs/dev/02 §2.1.2); readable by the page, which clears it. */
export function announceAccountLinked(cookies: Cookies): void {
	cookies.set(ACCOUNT_LINKED_COOKIE, '1', {
		path: '/',
		httpOnly: false,
		sameSite: 'lax',
		secure: cookieSecure(),
		maxAge: 600
	});
}

// The language for pages before sign-in and for `<html lang>` on the first byte; a signed-in profile is the real preference (docs/dev/02 §2.19).

export function setLocaleCookie(cookies: Cookies, locale: Locale): void {
	cookies.set(LOCALE_COOKIE, locale, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: cookieSecure(),
		maxAge: LOCALE_COOKIE_MAX_AGE
	});
}
