import { immichMediaUrl } from '../../../immich/media-url';
import type { LibraryPhoto, LibraryView } from '../../../immich/library';
import type { Viewer } from '../../access/visibility';
import { cameraDayOf as dayOf, cameraDaysWindow, DAY_MS, MAX_OFFSET_MS } from './camera-day';
import type { ImmichAsset, ImmichGateway } from './gateway';
import type { ImmichMediaSigner } from './signed-media';

// Any member may browse the whole library (ADR-129), so a photo is signed for the household, not a contact, and the proxy checks nothing more.

export interface ImmichLibraryDeps {
	gateway: Pick<
		ImmichGateway,
		'takenAssets' | 'smartSearch' | 'timelineMonths' | 'albums' | 'albumAssets' | 'timelinePhoto'
	>;
	signer: ImmichMediaSigner;
}

/** Most photos a day shows; a day with more is cut, not paged — the picker takes 20 at a time. */
export const LIBRARY_DAY_LIMIT = 500;

/** How many best matches a search shows; Immich pages a smart search no further. */
export const LIBRARY_SEARCH_LIMIT = 60;

/** The longest description passed on to Immich. */
export const LIBRARY_QUERY_MAX_LENGTH = 200;

/** How many photos one step of the neighbours' search reads, and how many steps it takes at most. */
const NEIGHBOUR_PAGE = 100;
const NEIGHBOUR_PAGES = 5;

/** Every photo of `day` on the camera's clock, oldest first, with the nearest earlier and later day that has any; a failure reads as "Immich didn't answer". */
export async function readLibraryDay(
	deps: ImmichLibraryDeps,
	viewer: Viewer,
	day: string
): Promise<LibraryView> {
	const start = Date.parse(`${day}T00:00:00Z`);
	const instant = (ms: number) => new Date(ms).toISOString();
	const [photos, earlier, later] = await Promise.all([
		deps.gateway.takenAssets(cameraDaysWindow(day, day), 'oldest', LIBRARY_DAY_LIMIT, null),
		nearestDay(
			deps,
			{ from: null, before: instant(start + MAX_OFFSET_MS) },
			'newest',
			(other) => other < day
		),
		nearestDay(
			deps,
			{ from: instant(start + DAY_MS - MAX_OFFSET_MS), before: null },
			'oldest',
			(other) => other > day
		)
	]);
	if (!photos.ok || !earlier.ok || !later.ok) return { state: 'unreachable' };
	const ofTheDay = photos.value.assets.filter((asset) => dayOf(asset) === day);
	return {
		state: 'day',
		day,
		photos: await signLibraryPhotos(deps.signer, viewer, ofTheDay),
		earlier: earlier.day,
		later: later.day
	};
}

/** Best matches first; `searchOff` without machine learning, and an empty description asks Immich nothing. */
export async function searchLibrary(
	deps: ImmichLibraryDeps,
	viewer: Viewer,
	query: string
): Promise<LibraryView> {
	const description = query.trim().slice(0, LIBRARY_QUERY_MAX_LENGTH);
	if (description === '') return { state: 'found', photos: [] };
	const found = await deps.gateway.smartSearch(description, LIBRARY_SEARCH_LIMIT);
	if (!found.ok) return { state: 'unreachable' };
	if (!found.value.enabled) return { state: 'searchOff' };
	return {
		state: 'found',
		photos: await signLibraryPhotos(deps.signer, viewer, found.value.assets)
	};
}

/** What Immich said, as signed into the preview, never what the browser sends; null for another token or when Immich did not say. */
export async function libraryCopyTakenAt(
	signer: ImmichMediaSigner,
	viewer: Viewer,
	token: string
): Promise<string | null> {
	const verified = await signer.verify(token);
	if (!verified.ok) return null;
	const { media } = verified;
	if (media.kind !== 'library' || media.householdId !== viewer.householdId) return null;
	return media.size === 'preview' ? (media.takenAt ?? null) : null;
}

/** For a copy from Immich its signed preview's date (nothing without Immich); otherwise the browser's EXIF `takenAt`, for the command to check. */
export async function photoTakenAt<T>(
	signer: ImmichMediaSigner | null,
	viewer: Viewer,
	sent: { immichToken: unknown; takenAt: T }
): Promise<T | string | null> {
	if (typeof sent.immichToken !== 'string') return sent.takenAt;
	return signer ? libraryCopyTakenAt(signer, viewer, sent.immichToken) : null;
}

/** The first day past `day` in `order` with a photo; the day's own photos are stepped over a page at a time, for a bounded number of pages. */
async function nearestDay(
	deps: ImmichLibraryDeps,
	window: { from: string | null; before: string | null },
	order: 'oldest' | 'newest',
	isPast: (other: string) => boolean
): Promise<{ ok: true; day: string | null } | { ok: false }> {
	let cursor: string | null = null;
	for (let page = 0; page < NEIGHBOUR_PAGES; page++) {
		const listed = await deps.gateway.takenAssets(window, order, NEIGHBOUR_PAGE, cursor);
		if (!listed.ok) return { ok: false };
		const next = listed.value.assets.map(dayOf).find((other) => other !== null && isPast(other));
		if (next) return { ok: true, day: next };
		cursor = listed.value.nextCursor;
		if (cursor === null) break;
	}
	return { ok: true, day: null };
}

/** The photos with their URLs, signed for the viewer's household; the preview carries the date. */
export function signLibraryPhotos(
	signer: ImmichMediaSigner,
	viewer: Viewer,
	assets: readonly ImmichAsset[]
): Promise<LibraryPhoto[]> {
	return Promise.all(
		assets.map(async ({ id, takenAt }) => {
			const photo = { kind: 'library', householdId: viewer.householdId, assetId: id } as const;
			const [thumbnail, preview] = await Promise.all([
				signer.sign({ ...photo, size: 'thumbnail' }),
				signer.sign({ ...photo, size: 'preview', ...(takenAt === null ? {} : { takenAt }) })
			]);
			return {
				id,
				takenAt,
				thumbnailUrl: immichMediaUrl(thumbnail),
				previewUrl: immichMediaUrl(preview)
			};
		})
	);
}
