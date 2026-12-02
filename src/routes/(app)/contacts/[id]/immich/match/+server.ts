import { error } from '@sveltejs/kit';
import { answerMatchHint } from '#lib/server/immich/routes.js';
import { say } from '#lib/server/i18n/say.js';
import type { RequestHandler } from './$types';

// Asked for after the page loads, so reading Immich's people never holds it up; decided in `#lib/server/immich/routes.ts` (docs/dev/02 §2.24.7).
export const GET: RequestHandler = async ({ locals, params }) => {
	const viewer = locals.user ? { id: locals.user.id, householdId: locals.user.householdId } : null;
	const answer = await answerMatchHint(
		locals.services.immich?.immichMatchingDeps ?? null,
		viewer,
		params.id
	);
	if (answer instanceof Response) return answer;
	throw error(answer.status, say(locals, answer.message));
};
