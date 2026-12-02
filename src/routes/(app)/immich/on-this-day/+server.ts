import { error } from '@sveltejs/kit';
import { answerImmichMemories } from '#lib/server/immich/memories-route.js';
import { say } from '#lib/server/i18n/say.js';
import type { RequestHandler } from './$types';

// Decided and tested in `#lib/server/immich/memories-route.ts` (docs/dev/02 §2.12.1).
export const GET: RequestHandler = async ({ locals, url }) => {
	const viewer = locals.user ? { id: locals.user.id, householdId: locals.user.householdId } : null;
	const answer = await answerImmichMemories(
		locals.services.immich?.immichMemoryDeps ?? null,
		viewer,
		{
			day: url.searchParams.get('day'),
			year: url.searchParams.get('year'),
			from: url.searchParams.get('from')
		}
	);
	if (answer instanceof Response) return answer;
	throw error(answer.status, say(locals, answer.message));
};
