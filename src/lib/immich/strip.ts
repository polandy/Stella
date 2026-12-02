// A page of a linked person's latest photos, as `/contacts/{id}/immich/photos` sends it (docs/dev/02 §2.24.3).

/** One photo in the strip. */
export interface GlimpsePhoto {
	/** Immich's id for the photo, which keys it in the strip. */
	id: string;
	/** The day it was taken (`YYYY-MM-DD`), or null when Immich does not say. */
	takenOn: string | null;
	/** Signed, at Immich's `thumbnail` size: the strip's tile. */
	thumbnailUrl: string;
	/** Signed, at Immich's `preview` size: the viewer's picture. */
	previewUrl: string;
	/** The photo in Immich's web app, for every member who sees the person (docs/dev/04 ADR-102). */
	openUrl: string;
}

/** `with`: photos together with someone (§2.24.8); `of`: someone else's, from a face they hold (§2.24.2); null for the person's own. */
export type GlimpseScope = { with: string } | { of: string } | null;

/** A page of the strip, or why there is none. */
export type ImmichGlimpse =
	| { state: 'photos'; photos: GlimpsePhoto[]; nextCursor: string | null }
	| { state: 'personGone' }
	| { state: 'unreachable' };

/** A photo added between pages shows once, where it already is. */
export function withPage(
	shown: readonly GlimpsePhoto[],
	page: readonly GlimpsePhoto[]
): GlimpsePhoto[] {
	const seen = new Set(shown.map((photo) => photo.id));
	return [...shown, ...page.filter((photo) => !seen.has(photo.id))];
}
