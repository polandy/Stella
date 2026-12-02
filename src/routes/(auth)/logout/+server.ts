import { redirect } from '@sveltejs/kit';
import { clearSessionCookie, SESSION_COOKIE } from '#lib/server/auth/cookies.js';
import { planRpLogout, SIGNED_OUT_PATH } from '#lib/server/auth/oidc/logout.js';
import { signOut } from '#lib/server/auth/session.js';
import type { RequestHandler } from './$types';

// The Stella session is revoked and its cookie cleared first and unconditionally; the provider's end_session bounce is optional (docs/dev/02 §2.1).

export const POST: RequestHandler = async ({ cookies, locals }) => {
	const token = cookies.get(SESSION_COOKIE);
	const { oidcIdToken } = token
		? await signOut(locals.services.auth.sessionDeps, token)
		: { oidcIdToken: null };
	clearSessionCookie(cookies);

	const providerLogout = await planRpLogout(locals.services.auth.rpLogoutDeps, oidcIdToken);
	throw redirect(303, providerLogout ?? SIGNED_OUT_PATH, { external: true });
};
