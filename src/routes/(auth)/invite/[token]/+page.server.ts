import { error, fail, redirect } from '@sveltejs/kit';
import * as v from 'valibot';
import { createTranslator, messageKey, type MessageKey } from '#lib/i18n/translate.js';
import { setSessionCookie } from '#lib/server/auth/cookies.js';
import {
	acceptInvitation,
	EmailTakenError,
	InvitationUnusableError,
	invitationState
} from '#lib/server/auth/invitations.js';
import { createSession } from '#lib/server/auth/session.js';
import { say } from '#lib/server/i18n/say.js';
import type { Actions, PageServerLoad } from './$types';

// Reachable by whoever holds a live link, signed in or not (docs/dev/02 §2.1); the token is the whole credential, 48 random hex characters.

const InviteSchema = v.object({
	name: v.pipe(v.string(), v.trim(), v.minLength(1, messageKey('auth.setup.needName'))),
	email: v.pipe(v.string(), v.trim(), v.email(messageKey('auth.setup.needEmail'))),
	password: v.pipe(
		v.string(),
		v.minLength(8, messageKey('auth.setup.needPassword')),
		v.maxLength(128, messageKey('auth.setup.passwordTooLong'))
	)
});

// Without local sign-in the account the link makes could not sign in.
function requireLocal(locals: App.Locals): void {
	if (!locals.services.auth.methods.local) throw error(404, say(locals, 'errors.notFound'));
}

export const load: PageServerLoad = async ({ locals, params }) => {
	requireLocal(locals);
	if (locals.user) throw redirect(302, '/');
	const { invitationDeps } = locals.services.auth;
	return { state: await invitationState(invitationDeps, params.token) };
};

export const actions: Actions = {
	default: async ({ request, params, cookies, locals }) => {
		requireLocal(locals);
		const t = createTranslator(locals.locale);
		const form = await request.formData();
		const parsed = v.safeParse(InviteSchema, {
			name: form.get('name'),
			email: form.get('email'),
			password: form.get('password')
		});
		if (!parsed.success) {
			const issue = parsed.issues[0]?.message as MessageKey | undefined;
			return fail(400, { error: t(issue ?? 'auth.setup.invalidInput') });
		}

		const { invitationDeps, sessionDeps } = locals.services.auth;
		const user = await acceptInvitation(invitationDeps, params.token, {
			...parsed.output,
			locale: locals.locale
		}).catch((err: unknown) => {
			if (err instanceof InvitationUnusableError) return 'unusable' as const;
			if (err instanceof EmailTakenError) return 'taken' as const;
			throw err;
		});
		if (user === 'unusable') return fail(410, { error: t('auth.invite.unusable') });
		if (user === 'taken') return fail(409, { error: t('auth.invite.emailTaken') });

		const { token, session } = await createSession(sessionDeps, user.id);
		setSessionCookie(cookies, token, session.expiresAt);
		throw redirect(303, '/');
	}
};
