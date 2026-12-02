import { error } from '@sveltejs/kit';
import { answerImmichMedia } from '#lib/server/immich/routes.js';
import { say } from '#lib/server/i18n/say.js';
import type { RequestHandler } from './$types';

// Only for a token Stella signed (docs/dev/02 §2.24.4): the browser never reaches Immich and the key never leaves the server.
export const GET: RequestHandler = async ({ locals, params }) => {
	const viewer = locals.user ? { id: locals.user.id, householdId: locals.user.householdId } : null;
	const answer = await answerImmichMedia(
		locals.services.immich?.immichMediaDeps ?? null,
		viewer,
		params.token
	);
	if (answer instanceof Response) return answer;
	throw error(answer.status, say(locals, answer.message));
};
