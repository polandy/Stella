import { error } from '@sveltejs/kit';
import { answerLibrary } from '#lib/server/immich/routes.js';
import { say } from '#lib/server/i18n/say.js';
import type { RequestHandler } from './$types';

// Decided and tested in `#lib/server/immich/routes.ts` (docs/dev/02 §2.24.9).
export const GET: RequestHandler = async ({ locals, url }) => {
	const viewer = locals.user ? { id: locals.user.id, householdId: locals.user.householdId } : null;
	const answer = await answerLibrary(locals.services.immich?.immichLibraryDeps ?? null, viewer, {
		day: url.searchParams.get('day'),
		q: url.searchParams.get('q'),
		month: url.searchParams.get('month'),
		album: url.searchParams.get('album'),
		cursor: url.searchParams.get('cursor')
	});
	if (answer instanceof Response) return answer;
	throw error(answer.status, say(locals, answer.message));
};
