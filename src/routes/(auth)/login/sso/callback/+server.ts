import { error, redirect } from '@sveltejs/kit';
import {
	announceAccountLinked,
	clearOidcTransaction,
	readOidcTransaction,
	setSessionCookie
} from '#lib/server/auth/cookies.js';
import { completeOidcLogin } from '#lib/server/auth/oidc/login.js';
import { say } from '#lib/server/i18n/say.js';
import { getLogger } from '#lib/server/log/index.js';
import type { RequestHandler } from './$types';

// Any failure returns to the login page with an error flag, never a blank page.

export const GET: RequestHandler = async ({ url, cookies, locals }) => {
	if (!locals.services.auth.methods.oidc) throw error(404, say(locals, 'errors.notFound'));

	const code = url.searchParams.get('code');
	const state = url.searchParams.get('state');
	const transaction = readOidcTransaction(cookies);
	clearOidcTransaction(cookies);

	// A signed-in member keeps their session: a crafted callback must not swap it for another account.
	if (locals.user) throw redirect(303, '/');

	if (!code || !state || !transaction || transaction.state !== state) {
		throw redirect(302, '/login?error=sso');
	}

	let result;
	try {
		const { completeLoginDeps, sessionDeps } = locals.services.auth;
		result = await completeOidcLogin(
			{ ...completeLoginDeps, sessions: sessionDeps },
			{
				code,
				codeVerifier: transaction.codeVerifier,
				expectedNonce: transaction.nonce
			}
		);
	} catch (failure) {
		// The visitor sees one sentence; the operator needs the cause.
		console.error(`[sso] ${locals.requestId} sign-in failed:`, failure);
		throw redirect(302, '/login?error=sso');
	}

	if (!result.ok) {
		throw redirect(302, `/login?error=${result.reason}`);
	}

	const { userId, token, session, closed } = result;
	setSessionCookie(cookies, token, session.expiresAt);
	if (closed) {
		getLogger().info('sso account linked', { requestId: locals.requestId, userId, ...closed });
		if (Object.values(closed).some((count) => count > 0)) announceAccountLinked(cookies);
	}
	throw redirect(303, '/');
};
