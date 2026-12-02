import { error, json } from '@sveltejs/kit';
import type { CircleDeletionCounts } from '#lib/circles/deletion.js';
import { requireRemover } from '#lib/server/auth/guards.js';
import { CircleGoneError } from '#lib/server/domain/circles/circle-details.js';
import { circleDeletionPreview } from '#lib/server/domain/circles/delete-circle.js';
import { translator } from '#lib/server/i18n/say.js';
import type { RequestHandler } from './$types';

// Asked for only when the confirm step opens, so `load` does not count photos on every visit; 404 for a circle the viewer may not delete, cannot see, or that is gone.
export const GET: RequestHandler = async ({ params, locals }) => {
	const remover = requireRemover(locals);
	try {
		const preview = await circleDeletionPreview(
			locals.services.circles.circleDeletionDeps,
			remover,
			params.id
		);
		// The shape the confirm step reads (`circleDeletionSentences`), held to it by the compiler.
		return json(preview satisfies CircleDeletionCounts);
	} catch (err) {
		if (err instanceof CircleGoneError) throw error(404, err.phrase(translator(locals)));
		throw err;
	}
};
