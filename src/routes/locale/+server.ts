import { error, redirect, type RequestHandler } from '@sveltejs/kit';
import { isLocale } from '#lib/i18n/locales.js';
import { createTranslator } from '#lib/i18n/translate.js';
import { changeLocale } from '#lib/server/auth/accounts.js';
import { setLocaleCookie } from '#lib/server/auth/cookies.js';
import { safeDestination } from '#lib/server/http/safe-redirect.js';

// The one place the language is chosen (docs/dev/02 §2.19), outside both groups so a visitor without an account can use it; a plain form post, so it works without JavaScript.

export const POST: RequestHandler = async ({ request, cookies, locals }) => {
	const form = await request.formData();
	const requested = form.get('locale');

	if (!isLocale(requested)) {
		throw error(400, createTranslator(locals.locale)('settings.language.unsupported'));
	}

	// The profile is the lasting choice; the cookie carries it while signed out and to the next first paint.
	if (locals.user) await changeLocale(locals.services.auth.accountDeps, locals.user.id, requested);
	setLocaleCookie(cookies, requested);

	throw redirect(303, safeDestination(form.get('redirectTo')));
};
