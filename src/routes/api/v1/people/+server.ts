import { json } from '@sveltejs/kit';
import { unauthorized } from '#lib/server/api/responses.js';
import { findPeople } from '#lib/server/domain/import/api/lookup.js';
import type { RequestHandler } from './$types';

// How a script finds the id to name as `existingId` (docs/dev/02 §2.16.1).
export const GET: RequestHandler = async ({ locals, url }) => {
	const user = locals.user;
	if (!user) return unauthorized();
	const viewer = { id: user.id, householdId: user.householdId };
	return json({
		people: await findPeople(
			locals.services.household.searchDeps,
			viewer,
			url.searchParams.get('q') ?? ''
		)
	});
};
