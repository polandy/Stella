import { error } from '@sveltejs/kit';
import { answerGlimpse } from '#lib/server/immich/routes.js';
import { say } from '#lib/server/i18n/say.js';
import type { RequestHandler } from './$types';

// A page of a linked person's Immich photos (§2.24.3), `?with=` together (§2.24.8), `?of=` for *Find in Immich* (§2.24.2); fetched after the page, decided in `#lib/server/immich/routes.ts`.
export const GET: RequestHandler = async ({ locals, params, url }) => {
	const viewer = locals.user ? { id: locals.user.id, householdId: locals.user.householdId } : null;
	const answer = await answerGlimpse(
		locals.services.immich?.immichGlimpseDeps ?? null,
		viewer,
		params.id,
		url.searchParams.get('cursor'),
		{ with: url.searchParams.get('with'), of: url.searchParams.get('of') }
	);
	if (answer instanceof Response) return answer;
	throw error(answer.status, say(locals, answer.message));
};
