import { error } from '@sveltejs/kit';
import { answerLibraryMonths } from '#lib/server/immich/routes.js';
import { say } from '#lib/server/i18n/say.js';
import type { RequestHandler } from './$types';

// Decided and tested in `#lib/server/immich/routes.ts` (docs/dev/02 §2.24.9).
export const GET: RequestHandler = async ({ locals }) => {
	const viewer = locals.user ? { id: locals.user.id, householdId: locals.user.householdId } : null;
	const answer = await answerLibraryMonths(
		locals.services.immich?.immichLibraryDeps ?? null,
		viewer
	);
	if (answer instanceof Response) return answer;
	throw error(answer.status, say(locals, answer.message));
};
