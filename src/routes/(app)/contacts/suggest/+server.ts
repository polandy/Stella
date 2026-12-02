import { json } from '@sveltejs/kit';
import { requireViewer } from '#lib/server/auth/guards.js';
import { suggestNameCandidates } from '#lib/server/domain/contacts/suggestions.js';
import type { RequestHandler } from './$types';

// Read-only, visibility-scoped like every other read (docs/dev/02 §2.2.1).

export const GET: RequestHandler = async ({ locals, url }) => {
	const viewer = requireViewer(locals);
	const candidates = await suggestNameCandidates(locals.services.people.suggestionDeps, viewer, {
		firstName: url.searchParams.get('firstName'),
		lastName: url.searchParams.get('lastName')
	});
	return json(candidates);
};
