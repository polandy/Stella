import { isWholeDay } from '../../dates/calendar';
import type { MessageKey } from '../../i18n/translate';
import { isMonth } from '../../immich/library-nav';
import type { GlimpseScope } from '../../immich/strip';
import type { Viewer } from '../access/visibility';
import {
	faceUrlFor,
	openImmichMedia,
	readImmichGlimpse,
	type ImmichGlimpseDeps,
	type ImmichMediaDeps,
	type ImmichMediaRefusal
} from '../domain/immich/glimpse';
import {
	isAssetCursor,
	isImmichId,
	isServableImageType,
	type ImmichFailure
} from '../domain/immich/gateway';
import { readLibraryDay, searchLibrary, type ImmichLibraryDeps } from '../domain/immich/library';
import { readLibraryAlbum, readLibraryAlbums } from '../domain/immich/library-albums';
import { readLibraryMonth, readLibraryMonths } from '../domain/immich/library-timeline';
import { findImmichFaces, type ImmichLinkDeps } from '../domain/immich/links';
import { findLikelyMatchFor, type PersonMatchDeps } from '../domain/immich/person-match';
import type { ImmichMediaSigner } from '../domain/immich/signed-media';

// Decided here, tested without a server (docs/dev/02 §2.24.3); every image comes through one proxy for a token signed after the access check (docs/dev/04 ADR-097), and nothing is kept (ADR-099).

/** Never kept on a device (docs/dev/04 ADR-099): Immich may delete or lock a photo away at any moment, and a signed URL is meant for one page. */
export const IMMICH_MEDIA_CACHE_CONTROL = 'private, no-store';

/** The status, and what to say as a message key. */
export interface RouteRefusal {
	status: 401 | 404 | 502;
	message: MessageKey;
}

const NOT_SIGNED_IN: RouteRefusal = { status: 401, message: 'errors.notSignedIn' };
const NOT_FOUND: RouteRefusal = { status: 404, message: 'errors.notFound' };
const IMMICH_FAILED: RouteRefusal = { status: 502, message: 'errors.notFound' };

/** Every refusal reads "not found", so the proxy cannot tell a bad token from a person out of reach or a deleted photo. */
const MEDIA_REFUSAL: Record<ImmichMediaRefusal, RouteRefusal> = {
	invalid: NOT_FOUND,
	expired: NOT_FOUND,
	notVisible: NOT_FOUND,
	notLinked: NOT_FOUND,
	notFound: NOT_FOUND,
	unauthorized: IMMICH_FAILED,
	forbidden: IMMICH_FAILED,
	unreachable: IMMICH_FAILED
};

/** The one image a signed token names, through Stella. */
export async function answerImmichMedia(
	deps: ImmichMediaDeps | null,
	viewer: Viewer | null,
	token: string
): Promise<Response | RouteRefusal> {
	if (!viewer) return NOT_SIGNED_IN;
	if (!deps) return NOT_FOUND;

	const outcome = await openImmichMedia(deps, viewer, token);
	if (!outcome.ok) return MEDIA_REFUSAL[outcome.refusal];
	// Checked again whatever adapter is wired: these bytes are served from Stella's origin.
	if (!isServableImageType(outcome.image.contentType)) return IMMICH_FAILED;

	return new Response(outcome.image.bytes, {
		headers: {
			'Content-Type': outcome.image.contentType,
			'Content-Length': String(outcome.image.bytes.byteLength),
			'Cache-Control': IMMICH_MEDIA_CACHE_CONTROL,
			// The type is the one checked above; the browser must not guess another.
			'X-Content-Type-Options': 'nosniff'
		}
	});
}

/** At most one may be given. */
export interface GlimpseQuery {
	with: string | null;
	of: string | null;
}

const OWN_PHOTOS: GlimpseQuery = { with: null, of: null };

/** Or `invalid` for a query that asks two questions at once. */
function glimpseScope(query: GlimpseQuery): GlimpseScope | 'invalid' {
	if (query.with !== null && query.of !== null) return 'invalid';
	if (query.with !== null) return { with: query.with };
	if (query.of !== null) return { of: query.of };
	return null;
}

/** `GET /contacts/{id}/immich/photos`: a strip page, `with` for shared photos (docs/dev/02 §2.24.8), `of` for another linked person's own; only for a visible, suitably linked person, an Immich failure said in the body. */
export async function answerGlimpse(
	deps: ImmichGlimpseDeps | null,
	viewer: Viewer | null,
	contactId: string,
	cursor: string | null,
	query: GlimpseQuery = OWN_PHOTOS
): Promise<Response | RouteRefusal> {
	if (!viewer) return NOT_SIGNED_IN;
	if (!deps) return NOT_FOUND;
	const scope = glimpseScope(query);
	if (scope === 'invalid') return NOT_FOUND;
	const glimpse = await readImmichGlimpse(deps, viewer, contactId, cursor, scope);
	if (!glimpse) return NOT_FOUND;
	return Response.json(glimpse, { headers: { 'Cache-Control': IMMICH_MEDIA_CACHE_CONTROL } });
}

/** Exactly one of `?day=`, `?q=`, `?month=`, `?album=`; `?cursor=` only with a month or an album. */
export interface LibraryQuery {
	day: string | null;
	q: string | null;
	month?: string | null;
	album?: string | null;
	cursor?: string | null;
}

/** `GET /immich/library`: a day, a search, or a page of a month or album for the upload picker (docs/dev/02 §2.24.9), any member; an Immich failure is said in the body. */
export async function answerLibrary(
	deps: ImmichLibraryDeps | null,
	viewer: Viewer | null,
	query: LibraryQuery
): Promise<Response | RouteRefusal> {
	if (!viewer) return NOT_SIGNED_IN;
	if (!deps) return NOT_FOUND;
	const { day, q, month = null, album = null, cursor = null } = query;
	if ([day, q, month, album].filter((given) => given !== null).length !== 1) return NOT_FOUND;
	if (day !== null && !isWholeDay(day)) return NOT_FOUND;
	if (month !== null && !isMonth(month)) return NOT_FOUND;
	if (album !== null && !isImmichId(album)) return NOT_FOUND;
	const paged = month !== null || album !== null;
	if (cursor !== null && (!paged || !isAssetCursor(cursor))) return NOT_FOUND;
	const view =
		day !== null
			? await readLibraryDay(deps, viewer, day)
			: month !== null
				? await readLibraryMonth(deps, viewer, month, cursor)
				: album !== null
					? await readLibraryAlbum(deps, viewer, album, cursor)
					: await searchLibrary(deps, viewer, q ?? '');
	return Response.json(view, { headers: { 'Cache-Control': IMMICH_MEDIA_CACHE_CONTROL } });
}

/** The timeline's months for the years overview (docs/dev/02 §2.24.9); a key without `timeline.read` answers `forbidden` in the body. */
export async function answerLibraryMonths(
	deps: ImmichLibraryDeps | null,
	viewer: Viewer | null
): Promise<Response | RouteRefusal> {
	if (!viewer) return NOT_SIGNED_IN;
	if (!deps) return NOT_FOUND;
	return Response.json(await readLibraryMonths(deps), {
		headers: { 'Cache-Control': IMMICH_MEDIA_CACHE_CONTROL }
	});
}

/** The albums for the picker's list (docs/dev/02 §2.24.9); a key without `album.read` answers `forbidden` in the body. */
export async function answerLibraryAlbums(
	deps: ImmichLibraryDeps | null,
	viewer: Viewer | null
): Promise<Response | RouteRefusal> {
	if (!viewer) return NOT_SIGNED_IN;
	if (!deps) return NOT_FOUND;
	return Response.json(await readLibraryAlbums(deps, viewer), {
		headers: { 'Cache-Control': IMMICH_MEDIA_CACHE_CONTROL }
	});
}

/** What the picker says when Immich did not give it faces. */
const FAILURE_MESSAGE: Record<ImmichFailure, MessageKey> = {
	unauthorized: 'immich.error.keyRejected',
	forbidden: 'immich.settings.scope.person.read',
	notFound: 'immich.error.unreachable',
	unreachable: 'immich.error.unreachable'
};

export interface FaceSearchDeps {
	/** Null when this instance has no Immich. */
	immich: (Pick<ImmichLinkDeps, 'gateway' | 'links'> & { signer: ImmichMediaSigner }) | null;
	/** Whether the member may see the person the picker is for. */
	isContactVisible(viewer: Viewer, contactId: string): Promise<boolean>;
	say(key: MessageKey): string;
}

/** `GET /contacts/{id}/immich/faces?q=`: faces marked when another's, signed for this picker; only for a visible person, so it never probes the library; failures said in the body. */
export async function answerFaceSearch(
	deps: FaceSearchDeps,
	viewer: Viewer | null,
	contactId: string,
	query: string
): Promise<Response | RouteRefusal> {
	if (!viewer) return NOT_SIGNED_IN;
	if (!deps.immich) return NOT_FOUND;
	if (!(await deps.isContactVisible(viewer, contactId)))
		return { status: 404, message: 'errors.contact.notFound' };

	const found = await findImmichFaces(deps.immich, viewer, query);
	if (!found.ok)
		return Response.json({ faces: [], error: deps.say(FAILURE_MESSAGE[found.failure]) });
	const { signer } = deps.immich;
	const faces = await Promise.all(
		found.faces.map(async (face) => ({
			...face,
			faceUrl: await faceUrlFor(signer, contactId, face.id)
		}))
	);
	return Response.json({ faces, error: null });
}

/** The face *Find your people* would link (docs/dev/02 §2.24.7), or null; only for a visible person, and Immich not answering is no suggestion rather than an error. */
export async function answerMatchHint(
	deps: PersonMatchDeps | null,
	viewer: Viewer | null,
	contactId: string
): Promise<Response | RouteRefusal> {
	if (!viewer) return NOT_SIGNED_IN;
	if (!deps) return NOT_FOUND;
	const outcome = await findLikelyMatchFor(deps, viewer, contactId);
	if (outcome.kind === 'notVisible') return { status: 404, message: 'errors.contact.notFound' };
	const match = outcome.kind === 'answered' ? outcome.match : null;
	return Response.json({ match }, { headers: { 'Cache-Control': IMMICH_MEDIA_CACHE_CONTROL } });
}
