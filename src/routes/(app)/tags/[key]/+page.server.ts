import { requireViewer } from '#lib/server/auth/guards.js';
import { membersViewerFirst } from '#lib/server/domain/household/members.js';
import { buildStream } from '#lib/server/domain/stream/stream.js';
import { tagKey } from '#lib/hashtags/hashtags.js';
import { TAG_PAGE_LIMIT, tagSummary } from '#lib/hashtags/tag-pages.js';
import type { PageServerLoad } from './$types';
import { streamForView } from '../../_shared/stream-view';

// The stream's own read narrowed to the tag (docs/dev/02 §2.20.2): another's private moment never shows, and a tag only there reads as unknown.
export const load: PageServerLoad = async ({ locals, params }) => {
	const viewer = requireViewer(locals);
	const key = tagKey(params.key);

	const [members, items, entryTags] = await Promise.all([
		membersViewerFirst(locals.services.household.memberDeps, viewer),
		buildStream(
			locals.services.media.streamDeps,
			viewer,
			{ kind: 'moment', memberId: null, tags: [key] },
			TAG_PAGE_LIMIT
		),
		locals.services.story.entryTags.listVisibleTo(viewer)
	]);
	// A read narrowed to a tag holds only moments; the narrowing here says so to the types.
	const moments = (
		await streamForView(
			{
				names: locals.services.people.contactNameDeps,
				immichPhotos: {
					reads: locals.services.media.entryImmichPhotos,
					signer: locals.services.immich?.signer ?? null
				}
			},
			viewer,
			items
		)
	).filter((item) => item.kind === 'moment');
	const summary = tagSummary(key, entryTags, moments);

	return {
		key,
		// The breadcrumb's last step: the household's spelling, or what was asked for.
		tag: { name: summary?.name ?? params.key },
		summary,
		members,
		stream: moments
	};
};
