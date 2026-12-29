import { mentionToken } from '#lib/mentions/mentions.js';
import { LINK_PARAM } from '#lib/stream/link-hint.js';
import type { Viewer } from '#lib/server/access/visibility.js';
import type { KinshipGraphReads } from '#lib/server/domain/relationships/suggestion-review.js';
import { firstWithoutTie } from '#lib/server/domain/relationships/tie-between.js';

// Plain data so it is tested without a request (docs/dev/08 §8.5); `+page.server.ts` asks the household for the people named.

/** Query param that opens the composer pre-filled with one person's handle: `?about=<id>`. */
const ABOUT_PARAM = 'about';

/** A person the viewer may still act on, by the name they are shown under. */
interface OnList {
	id: string;
	displayName: string;
}

/** The people the address names: a link hint's pair, and the person a moment is about. */
export interface NamedPeople {
	pair: readonly [string, string];
	about: string;
	/** All of them, for one read of who the viewer may still act on. */
	ids: string[];
}

/** Who `?link=a,b` and `?about=` name; an absent one is ''. */
export function peopleNamedBy(params: URLSearchParams): NamedPeople {
	const [a = '', b = ''] = (params.get(LINK_PARAM) ?? '').split(',');
	const about = params.get(ABOUT_PARAM) ?? '';
	return { pair: [a, b], about, ids: [a, b, about].filter(Boolean) };
}

/** The hint only names people the viewer may see and who are not linked since; anything else is silently dropped. */
export async function linkSuggestionAmong(
	kinship: KinshipGraphReads,
	viewer: Viewer,
	named: NamedPeople,
	onList: readonly OnList[]
) {
	const nameOnList = new Map(onList.map((c) => [c.id, c.displayName]));
	const [a, b] = named.pair;
	const [nameA, nameB] = [nameOnList.get(a), nameOnList.get(b)];
	if (!nameA || !nameB) return null;
	if (!(await firstWithoutTie(kinship, viewer, a, [b]))) return null;
	return { a: { id: a, name: nameA }, b: { id: b, name: nameB } };
}

/** `?compose=tag`: the Tags page's empty state, whose moment starts with a tag. */
export const COMPOSE_TAG_HREF = '/?compose=tag';

/** "Write a moment" on a date opens the composer with that person in it; on the empty Tags page, with a `#` typed. */
export function composerFor(
	params: URLSearchParams,
	named: NamedPeople,
	onList: readonly OnList[]
) {
	const about = onList.find((c) => c.id === named.about);
	return {
		compose: params.has('compose') || about !== undefined,
		// As stored, so the composer takes the person as picked — a namesake too (docs/dev/02 §2.2.3).
		draft: about ? `${mentionToken(about.id)} ` : params.get('compose') === 'tag' ? '#' : null
	};
}

/** One photo a moment carries, as the composer posts it. */
export interface PostedPhoto {
	image: File;
	thumb: File;
	width: number;
	height: number;
	/** The id the composer named its command by, or null for one to be made here. */
	photoId: string | null;
}

/** `image`, `thumb`, `width`, `height` and `photoId` repeat in step; a pair that is not two files is skipped, a size that does not read is left for the command to refuse. */
export function photosPosted(form: FormData): PostedPhoto[] {
	const images = form.getAll('image');
	const thumbs = form.getAll('thumb');
	const widths = form.getAll('width');
	const heights = form.getAll('height');
	const photoIds = form.getAll('photoId');
	const posted: PostedPhoto[] = [];
	for (let i = 0; i < images.length; i++) {
		const image = images[i];
		const thumb = thumbs[i];
		if (!(image instanceof File) || !(thumb instanceof File)) continue;
		const photoId = photoIds[i];
		posted.push({
			image,
			thumb,
			width: Number(widths[i]),
			height: Number(heights[i]),
			photoId: typeof photoId === 'string' && photoId ? photoId : null
		});
	}
	return posted;
}
