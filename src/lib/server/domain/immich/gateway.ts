// The Immich port; `immich/http-gateway.ts` implements it, `gateway-payloads.ts` reads its untrusted answers (ADR-101).

/** A server version, as `GET /api/server/version` reports it. */
export interface ImmichVersion {
	major: number;
	minor: number;
	patch: number;
}

/** The Immich account the API key belongs to (`GET /api/users/me`). */
export interface ImmichOwner {
	name: string;
	email: string;
}

/** A person in the key owner's library — a face Immich grouped, and maybe named. */
export interface ImmichPerson {
	id: string;
	/** Empty when nobody has named the face yet. */
	name: string;
	/** Hidden in Immich: never offered by Stella (docs/dev/02 §2.24.2). */
	hidden: boolean;
}

/** One page of `GET /api/people`. */
export interface ImmichPeoplePage {
	people: ImmichPerson[];
	hasNextPage: boolean;
}

/** How many photos a person is in (`GET /api/people/{id}/statistics`). */
export interface ImmichStatistics {
	assets: number;
}

/** A photo in the library, as the glimpse needs it (docs/dev/02 §2.24.3). */
export interface ImmichAsset {
	id: string;
	/** The camera's wall clock, or a UTC instant when Immich only knows the file's; null when Immich does not say. */
	takenAt: string | null;
}

/** One page of a person's latest photos, and where the next page starts. */
export interface ImmichAssetPage {
	assets: ImmichAsset[];
	/** Immich's opaque cursor for the next page, or null on the last one. */
	nextCursor: string | null;
}

/** UTC instants, `from` inclusive, `before` exclusive, null open; Immich filters on the instant, not the camera's clock (docs/dev/02 §2.24.9). */
export interface ImmichTakenWindow {
	from: string | null;
	before: string | null;
}

/** A timeline month on the camera's clock; the count includes videos, so it is only about this many photos. */
export interface ImmichTimelineMonth {
	month: string;
	count: number;
}

/** An album the key's owner sees, own or shared; `from`/`to` are its first and last photo's days, none when empty. */
export interface ImmichAlbum {
	id: string;
	name: string;
	/** How many assets it holds — videos too, so a count of photos is only about this many. */
	count: number;
	coverAssetId: string | null;
	from: string | null;
	to: string | null;
}

/** A smart search's answer: the photos that match best, or that the library has it switched off. */
export type ImmichSmartSearch = { enabled: true; assets: ImmichAsset[] } | { enabled: false };

/** The photos any of these people is in, or only those all are in (Immich's `personIds.any` / `personIds.all`). */
export interface ImmichPeopleFilter {
	personIds: readonly string[];
	match: 'any' | 'all';
}

/** The two sizes Immich renders a photo at, and the only ones Stella asks for. */
export type ImmichImageSize = 'thumbnail' | 'preview';

/** An image Immich sent, read whole: a face thumbnail is a few kilobytes, a preview a few hundred. */
export interface ImmichImage {
	bytes: Uint8Array<ArrayBuffer>;
	contentType: string;
}

/** Why a call did not answer: `unauthorized` 401, `forbidden` 403 (a scope missing), `notFound`, `unreachable` (down, timeout, 5xx, unreadable). */
export type ImmichFailure = 'unauthorized' | 'forbidden' | 'notFound' | 'unreachable';

/** A call's answer, or the reason there is none. */
export type ImmichOutcome<T> = { ok: true; value: T } | { ok: false; failure: ImmichFailure };

/** The calls Stella makes (docs/dev/04 §4.3). Implemented at the edge; faked in tests. Never throws. */
export interface ImmichGateway {
	/** The server's version; needs no scope. */
	version(): Promise<ImmichOutcome<ImmichVersion>>;
	/** Whose library the key reads (`user.read`). */
	owner(): Promise<ImmichOutcome<ImmichOwner>>;
	/** A page of the library's people, 1-based (`person.read`). */
	listPeople(page: number, size: number): Promise<ImmichOutcome<ImmichPeoplePage>>;
	/** The people whose name matches (`person.read`). */
	searchPeople(name: string): Promise<ImmichOutcome<ImmichPerson[]>>;
	/** One person by id (`person.read`). */
	person(id: string): Promise<ImmichOutcome<ImmichPerson>>;
	/** How many photos one person is in (`person.statistics`). */
	personStatistics(id: string): Promise<ImmichOutcome<ImmichStatistics>>;
	/** One person's face (`person.read`). */
	personThumbnail(id: string): Promise<ImmichOutcome<ImmichImage>>;
	/** The latest timeline photos, newest first; no people or a non-Immich id is `notFound` without asking. */
	latestAssets(
		people: ImmichPeopleFilter,
		limit: number,
		cursor: string | null
	): Promise<ImmichOutcome<ImmichAssetPage>>;
	/** Timeline photos within `window` in camera-clock order; archived, locked and trashed ones never come. */
	takenAssets(
		window: ImmichTakenWindow,
		order: 'oldest' | 'newest',
		limit: number,
		cursor: string | null
	): Promise<ImmichOutcome<ImmichAssetPage>>;
	/** Immich's smart search (CLIP), one page only; `enabled: false` when the library runs without machine learning. */
	smartSearch(query: string, limit: number): Promise<ImmichOutcome<ImmichSmartSearch>>;
	/** Every timeline month with its count (`timeline.read`); archived and locked assets not counted. */
	timelineMonths(): Promise<ImmichOutcome<ImmichTimelineMonth[]>>;
	/** Every album the key's owner sees, their own and those shared with them (`album.read`). */
	albums(): Promise<ImmichOutcome<ImmichAlbum[]>>;
	/** One album's timeline photos, oldest first; an unknown or non-Immich id is `notFound`. */
	albumAssets(
		albumId: string,
		limit: number,
		cursor: string | null
	): Promise<ImmichOutcome<ImmichAssetPage>>;
	/** One photo, if it is an image in the timeline (`asset.read`); anything else is `notFound`. */
	timelinePhoto(assetId: string): Promise<ImmichOutcome<ImmichAsset>>;
	/** One photo, at one of the sizes Immich renders (`asset.view`). */
	assetImage(assetId: string, size: ImmichImageSize): Promise<ImmichOutcome<ImmichImage>>;
}

/** No SVG: it can carry script, and these bytes are served from Stella's own origin. */
const SERVABLE_IMAGE_TYPES: ReadonlySet<string> = new Set([
	'image/jpeg',
	'image/png',
	'image/webp',
	'image/avif',
	'image/gif'
]);

/** Whether an image Immich sent may be served from Stella's origin as it is. */
export function isServableImageType(contentType: string): boolean {
	return SERVABLE_IMAGE_TYPES.has(contentType);
}

/** The read scopes the key needs, named as Immich names them (docs/dev/02 §2.24.1). */
export type ImmichScope =
	'user.read' | 'person.read' | 'person.statistics' | 'asset.read' | 'asset.view';

/** Scopes a feature needs that Stella can do without: lacking one hides only that feature. */
export type ImmichOptionalScope = 'timeline.read' | 'album.read';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Only UUIDs, refused rather than escaped: ids travel into URL paths, and a `..` must never reach `/api/people/{id}`. */
export function isImmichId(value: unknown): value is string {
	return typeof value === 'string' && UUID.test(value);
}

/** The longest cursor passed back to Immich; its own are far shorter. */
const MAX_CURSOR_LENGTH = 512;

/** Whether a value can be passed back to Immich as a page cursor: opaque, but bounded. */
export function isAssetCursor(value: unknown): value is string {
	return (
		typeof value === 'string' &&
		value !== '' &&
		value.length <= MAX_CURSOR_LENGTH &&
		!/[\u0000-\u001f]/.test(value)
	);
}
