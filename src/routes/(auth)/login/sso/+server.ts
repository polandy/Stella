import { redirect } from '@sveltejs/kit';
import { setOidcTransaction } from '#lib/server/auth/cookies.js';
import { createAuthorizationRequest } from '#lib/server/auth/oidc/login.js';
import type { RequestHandler } from './$types';

// Auth-code + PKCE; the one-time state, nonce and verifier wait for the callback in a short-lived cookie.

export const GET: RequestHandler = async ({ cookies, locals }) => {
	if (!locals.services.auth.methods.oidc) {
		throw redirect(302, '/login');
	}

	const request = await createAuthorizationRequest(locals.services.auth.authorizationRequestDeps);
	setOidcTransaction(cookies, {
		state: request.state,
		nonce: request.nonce,
		codeVerifier: request.codeVerifier
	});
	throw redirect(302, request.url, { external: true });
};
