import { redirect } from '@sveltejs/kit';
import { SessionEndedError } from '#lib/server/auth/api-tokens.js';
import { requestSessionId } from '#lib/server/auth/cookies.js';
import { requireUser } from '#lib/server/auth/guards.js';
import {
	CALENDAR_PATH_PREFIX,
	calendarLinkOf,
	issueCalendarLink,
	revokeCalendarLink
} from '#lib/server/auth/calendar-link.js';
import type { Actions, PageServerLoad } from './$types';

// A member's own calendar link (docs/dev/02 §2.13.4): the feed shows what its member may see, so nobody — an admin included — makes or withdraws one for someone else; kept hashed, and revoked at once without undo like an API token.

export const load: PageServerLoad = async ({ locals }) => {
	const user = requireUser(locals);
	return { link: await calendarLinkOf(locals.services.auth.apiTokenDeps, user.id) };
};

export const actions: Actions = {
	create: async ({ cookies, locals, url }) => {
		const user = requireUser(locals);
		const token = await issueCalendarLink(locals.services.auth.apiTokenDeps, {
			userId: user.id,
			sessionId: requestSessionId(cookies)
		}).catch((err: unknown) => {
			if (err instanceof SessionEndedError) throw redirect(303, '/login');
			throw err;
		});
		return { created: `${url.origin}${CALENDAR_PATH_PREFIX}${token}.ics` };
	},

	revoke: async ({ locals }) => {
		const user = requireUser(locals);
		await revokeCalendarLink(locals.services.auth.apiTokenDeps, user.id);
		return { revoked: true };
	}
};
