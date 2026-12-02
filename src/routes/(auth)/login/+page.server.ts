import { error, fail, redirect } from '@sveltejs/kit';
import * as v from 'valibot';
import { createTranslator, type MessageKey } from '#lib/i18n/translate.js';
import { authenticateLocal } from '#lib/server/auth/accounts.js';
import { setSessionCookie } from '#lib/server/auth/cookies.js';
import { createSession } from '#lib/server/auth/session.js';
import { getConfig } from '#lib/server/config.js';
import { say } from '#lib/server/i18n/say.js';
import type { LoginDenial } from '#lib/server/auth/oidc/types.js';
import { DEMO_ADMIN_EMAIL, DEMO_ADMIN_PASSWORD } from '#lib/server/db/demo-constants.js';
import type { Actions, PageServerLoad } from './$types';

const LoginSchema = v.object({
	email: v.pipe(v.string(), v.trim(), v.email()),
	password: v.pipe(v.string(), v.minLength(1))
});

// Message keys, rendered per request; keyed by every denial, so a new one cannot reach the page without its sentence.
const SSO_ERRORS: Record<LoginDenial | 'sso', MessageKey> = {
	sso: 'auth.sso.failed',
	'not-authorized': 'auth.sso.notAuthorized',
	'no-account': 'auth.sso.noAccount',
	removed: 'auth.sso.removed'
};

const isSsoError = (key: string): key is keyof typeof SSO_ERRORS => Object.hasOwn(SSO_ERRORS, key);

export const load: PageServerLoad = async ({ locals, url }) => {
	const t = createTranslator(locals.locale);
	if (locals.user) throw redirect(302, '/');
	if ((await locals.services.auth.accounts.countUsers()) === 0) throw redirect(302, '/setup');
	const { methods } = locals.services.auth;
	const errorKey = url.searchParams.get('error');
	return {
		localEnabled: methods.local,
		oidcEnabled: methods.oidc,
		// One-click demo sign-in, only while the demo seed is on (the credentials are public anyway).
		demoLogin:
			getConfig().seedDemo && methods.local
				? { email: DEMO_ADMIN_EMAIL, password: DEMO_ADMIN_PASSWORD }
				: null,
		ssoError: errorKey ? t(SSO_ERRORS[isSsoError(errorKey) ? errorKey : 'sso']) : null,
		// Set by the sign-out redirect, directly or on the way back from the provider.
		signedOut: url.searchParams.has('signedOut')
	};
};

export const actions: Actions = {
	default: async ({ request, cookies, locals, getClientAddress, setHeaders }) => {
		// Hiding the form is not enough: with local sign-in off, a crafted POST must not reach the passwords.
		if (!locals.services.auth.methods.local) throw error(404, say(locals, 'errors.notFound'));
		const t = createTranslator(locals.locale);
		const form = await request.formData();
		const parsed = v.safeParse(LoginSchema, {
			email: form.get('email'),
			password: form.get('password')
		});
		if (!parsed.success) {
			return fail(400, { error: t('auth.invalidInput') });
		}

		const { loginThrottle } = locals.services.auth;
		const address = getClientAddress();
		const wait = loginThrottle.blockedFor(parsed.output.email, address);
		if (wait !== null) {
			setHeaders({ 'Retry-After': String(wait) });
			return fail(429, { error: t('auth.tooManyAttempts') });
		}

		const user = await authenticateLocal(locals.services.auth.accountDeps, parsed.output);
		if (!user) {
			loginThrottle.recordFailure(parsed.output.email, address);
			return fail(400, { error: t('auth.invalidCredentials') });
		}
		loginThrottle.recordSuccess(parsed.output.email);

		const { token, session } = await createSession(locals.services.auth.sessionDeps, user.id);
		setSessionCookie(cookies, token, session.expiresAt);
		throw redirect(303, '/');
	}
};
