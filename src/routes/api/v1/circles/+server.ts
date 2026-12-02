import { json } from '@sveltejs/kit';
import { unauthorized } from '#lib/server/api/responses.js';
import { findCircles } from '#lib/server/domain/import/api/lookup.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, url }) => {
	const user = locals.user;
	if (!user) return unauthorized();
	const viewer = { id: user.id, householdId: user.householdId };
	return json({
		circles: await findCircles(
			locals.services.circles.circleDirectoryDeps,
			viewer,
			url.searchParams.get('q') ?? ''
		)
	});
};
