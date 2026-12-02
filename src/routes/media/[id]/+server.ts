import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { isImageMime } from '#lib/server/domain/media/avatars.js';
import { say } from '#lib/server/i18n/say.js';

// Never static: every request re-checks visibility through `PhotoFileReads` (§3.7, docs/dev/04 §4.6) so private media cannot leak; id-addressed and immutable, so cached aggressively but privately.
export const GET: RequestHandler = async ({ locals, params, url }) => {
	if (!locals.user) throw error(401, say(locals, 'errors.notSignedIn'));
	const viewer = { id: locals.user.id, householdId: locals.user.householdId };
	const variant = url.searchParams.has('thumb')
		? 'thumb'
		: url.searchParams.has('view')
			? 'view'
			: 'full';

	const file = await locals.services.media.photoFiles.getVisiblePhotoFile(
		viewer,
		params.id,
		variant
	);
	if (!file) throw error(404, say(locals, 'errors.notFound'));

	// A row restored or written by an older version may carry any type: never serve it as one the browser would run.
	if (!isImageMime(file.mime)) throw error(404, say(locals, 'errors.notFound'));

	// Streamed from disk rather than read into memory first: a full-size photo is megabytes.
	const opened = await locals.services.media.streams.open(file.path);
	if (!opened) throw error(404, say(locals, 'errors.notFound'));

	return new Response(opened.body, {
		headers: {
			'Content-Type': file.mime,
			'Content-Length': String(opened.size),
			'Cache-Control': 'private, max-age=31536000, immutable'
		}
	});
};
