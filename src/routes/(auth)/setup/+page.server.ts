import { fail, redirect } from '@sveltejs/kit';
import * as v from 'valibot';
import { createTranslator, messageKey, type MessageKey } from '#lib/i18n/translate.js';
import { registerFirstAdmin, SetupAlreadyDoneError } from '#lib/server/auth/accounts.js';
import { setSessionCookie } from '#lib/server/auth/cookies.js';
import { createSession } from '#lib/server/auth/session.js';
import { createAttemptLimiter, LOGIN_LIMITS } from '#lib/server/auth/attempt-limiter.js';
import { setupTokenAccepted } from '#lib/server/auth/setup-token.js';
import { systemClock } from '#lib/server/clock.js';
import type { Actions, PageServerLoad } from './$types';

// Only reachable while no account exists yet (docs/dev/02 §2.1).

// Messages are keys, so the schema stays language-free (docs/dev/02 §2.19).
const SetupSchema = v.object({
	householdName: v.pipe(
		v.string(),
		v.trim(),
		v.minLength(1, messageKey('auth.setup.needHousehold'))
	),
	name: v.pipe(v.string(), v.trim(), v.minLength(1, messageKey('auth.setup.needName'))),
	email: v.pipe(v.string(), v.trim(), v.email(messageKey('auth.setup.needEmail'))),
	password: v.pipe(
		v.string(),
		v.minLength(8, messageKey('auth.setup.needPassword')),
		v.maxLength(128, messageKey('auth.setup.passwordTooLong'))
	)
});

// Wrong tokens per client address, so the token cannot be guessed at leisure.
const tokenGuesses = createAttemptLimiter({
	clock: systemClock,
	maxFailures: LOGIN_LIMITS.address,
	windowMs: LOGIN_LIMITS.windowMs,
	maxKeys: 1000
});

export const load: PageServerLoad = async ({ locals }) => {
	if (locals.user) throw redirect(302, '/');
	if ((await locals.services.auth.accounts.countUsers()) > 0) throw redirect(302, '/login');
	return { tokenRequired: locals.services.auth.setupToken !== '' };
};

export const actions: Actions = {
	default: async ({ request, cookies, locals, getClientAddress, setHeaders }) => {
		// Everything this action says back is rendered here, in the language of the request.
		const t = createTranslator(locals.locale);
		const form = await request.formData();
		const address = getClientAddress();
		const wait = tokenGuesses.retryAfterSeconds(address);
		if (wait !== null) {
			setHeaders({ 'Retry-After': String(wait) });
			return fail(429, { error: t('auth.tooManyAttempts') });
		}
		const given = form.get('setupToken');
		if (
			!setupTokenAccepted(locals.services.auth.setupToken, typeof given === 'string' ? given : '')
		) {
			tokenGuesses.recordFailure(address);
			return fail(403, { error: t('auth.setup.badToken') });
		}
		const parsed = v.safeParse(SetupSchema, {
			householdName: form.get('householdName'),
			name: form.get('name'),
			email: form.get('email'),
			password: form.get('password')
		});
		if (!parsed.success) {
			// Every message in the schema above is a key; anything else would be a valibot default.
			const issue = parsed.issues[0]?.message as MessageKey | undefined;
			return fail(400, { error: t(issue ?? 'auth.setup.invalidInput') });
		}

		// The language the form was read in becomes the admin's stored preference.
		const user = await registerFirstAdmin(locals.services.auth.accountDeps, {
			...parsed.output,
			locale: locals.locale
		}).catch((err: unknown) => {
			// Set up already — or by another setup while this one was hashing its password.
			if (err instanceof SetupAlreadyDoneError) return null;
			throw err;
		});
		if (!user) return fail(409, { error: t('auth.setup.alreadyDone') });
		const { token, session } = await createSession(locals.services.auth.sessionDeps, user.id);
		setSessionCookie(cookies, token, session.expiresAt);
		throw redirect(303, '/');
	}
};
