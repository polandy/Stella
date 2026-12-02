import {
	readAlbums,
	readAssetPage,
	readOwner,
	readPeoplePage,
	readPerson,
	readPersonList,
	readStatistics,
	readTimelineMonths,
	readVersion
} from '../domain/immich/gateway-payloads';
import {
	isImmichId,
	isServableImageType,
	type ImmichFailure,
	type ImmichGateway,
	type ImmichImage,
	type ImmichImageSize,
	type ImmichOutcome
} from '../domain/immich/gateway';
import { readCapped } from '../http/read-capped';

// HTTP adapter for the `ImmichGateway` port (docs/dev/04 §4.3), key in `x-api-key`; nothing throws: refusals are answers, anything else is "unreachable", logged here, never with the key.

/** Short: a person page never waits on it, but a picker does. */
const TIMEOUT_MS = 5_000;

/** A 1000-person page is well under this. */
const MAX_JSON_BYTES = 2 * 1024 * 1024;

/** A thumbnail is a few kilobytes, a 1440 px preview a few hundred; anything near this is not what was asked for. */
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

export interface HttpImmichGatewayOptions {
	/** `IMMICH_URL`, without a trailing slash. */
	baseUrl: string;
	apiKey: string;
	/** Overridable for tests; defaults to the platform's `fetch`. */
	fetch?: typeof globalThis.fetch;
	/** Where a failure is reported; defaults to the server log. */
	log?: (message: string) => void;
}

/** Images in the timeline, never the archive or the locked folder. */
const TIMELINE_IMAGES = { type: { eq: 'IMAGE' }, visibility: { eq: 'timeline' } } as const;

const failed = (failure: ImmichFailure): { ok: false; failure: ImmichFailure } => ({
	ok: false,
	failure
});

export function createHttpImmichGateway({
	baseUrl,
	apiKey,
	fetch = globalThis.fetch,
	log = (message) => console.warn(message)
}: HttpImmichGatewayOptions): ImmichGateway {
	/** `byId` marks a call about one person, where Immich answers an id it no longer has with 400, meaning "not found". */
	async function ask<T>(
		path: string,
		read: (response: Response) => Promise<T | null>,
		byId = false,
		jsonBody?: unknown
	): Promise<ImmichOutcome<T>> {
		try {
			const response = await fetch(`${baseUrl}${path}`, {
				...(jsonBody === undefined
					? { headers: { 'x-api-key': apiKey, accept: 'application/json' } }
					: {
							method: 'POST',
							headers: {
								'x-api-key': apiKey,
								accept: 'application/json',
								'content-type': 'application/json'
							},
							body: JSON.stringify(jsonBody)
						}),
				// A redirect is a gateway in front of Immich sending Stella to a login page, never followed.
				redirect: 'manual',
				signal: AbortSignal.timeout(TIMEOUT_MS)
			});
			if (response.status === 401) return failed('unauthorized');
			if (response.status === 403) return failed('forbidden');
			if (response.status === 404 || (byId && response.status === 400)) return failed('notFound');
			if (response.status >= 300 && response.status < 400) {
				log(
					`[immich] ${path.split('?')[0]} was redirected (${response.status}); a forward-auth gateway in front of IMMICH_URL must let /api through`
				);
				return failed('unreachable');
			}
			if (!response.ok) {
				log(`[immich] ${path.split('?')[0]} answered ${response.status}`);
				return failed('unreachable');
			}
			const value = await read(response);
			if (value === null) {
				log(`[immich] ${path.split('?')[0]} answered with something Stella cannot read`);
				return failed('unreachable');
			}
			return { ok: true, value };
		} catch (error) {
			const reason = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
			log(`[immich] ${path.split('?')[0]} could not be reached (${reason})`);
			return failed('unreachable');
		}
	}

	const json =
		<T>(parse: (payload: unknown) => T | null) =>
		async (response: Response): Promise<T | null> => {
			const text = new TextDecoder().decode(await readCapped(response, MAX_JSON_BYTES));
			try {
				return parse(JSON.parse(text));
			} catch {
				return null; // Not JSON at all — a login page, say: reported as unreadable.
			}
		};

	async function image(response: Response): Promise<ImmichImage | null> {
		const contentType = (response.headers.get('content-type') ?? '')
			.split(';')[0]
			.trim()
			.toLowerCase();
		if (!isServableImageType(contentType)) return null;
		return { bytes: await readCapped(response, MAX_IMAGE_BYTES), contentType };
	}

	/** An id that is not Immich's never leaves Stella. */
	function aboutPerson<T>(
		id: string,
		suffix: string,
		read: (response: Response) => Promise<T | null>
	) {
		if (!isImmichId(id)) return Promise.resolve(failed('notFound'));
		return ask(`/api/people/${id}${suffix}`, read, true);
	}

	return {
		version: () => ask('/api/server/version', json(readVersion)),
		owner: () => ask('/api/users/me', json(readOwner)),
		listPeople: (page, size) =>
			ask(
				`/api/people?${new URLSearchParams({ page: String(page), size: String(size), withHidden: 'false' })}`,
				json(readPeoplePage)
			),
		searchPeople: (name) =>
			ask(
				`/api/search/person?${new URLSearchParams({ name, withHidden: 'false' })}`,
				json(readPersonList)
			),
		person: (id) => aboutPerson(id, '', json(readPerson)),
		personStatistics: (id) => aboutPerson(id, '/statistics', json(readStatistics)),
		personThumbnail: (id) => aboutPerson(id, '/thumbnail', image),
		latestAssets: ({ personIds, match }, limit, cursor) => {
			if (personIds.length === 0 || !personIds.every(isImmichId))
				return Promise.resolve(failed('notFound'));
			// The v3.2 search form (docs/dev/04 ADR-103), timeline images only (docs/dev/02 §2.24.3); a person Immich no longer has answers 400.
			return ask('/api/search/metadata', json(readAssetPage), true, {
				filter: {
					personIds: { [match]: [...personIds] },
					...TIMELINE_IMAGES
				},
				orderBy: { field: 'fileCreatedAt', direction: 'desc' },
				size: limit,
				...(cursor === null ? {} : { cursor })
			});
		},
		takenAssets: ({ from, before }, order, limit, cursor) =>
			// Timeline only (docs/dev/02 §2.24.9); ordered by the camera's clock, since Immich's `takenAt` is the file's instant.
			ask('/api/search/metadata', json(readAssetPage), false, {
				filter: {
					...TIMELINE_IMAGES,
					takenAt: {
						...(from === null ? {} : { gte: from }),
						...(before === null ? {} : { lt: before })
					}
				},
				orderBy: { field: 'localDateTime', direction: order === 'oldest' ? 'asc' : 'desc' },
				size: limit,
				...(cursor === null ? {} : { cursor })
			}),
		smartSearch: async (query, limit) => {
			const found = await ask('/api/search/smart', json(readAssetPage), true, {
				query,
				filter: TIMELINE_IMAGES,
				size: limit
			});
			if (found.ok) return { ok: true, value: { enabled: true, assets: found.value.assets } };
			// Immich answers a well-formed smart search with 400 only when machine learning is off.
			return found.failure === 'notFound'
				? { ok: true, value: { enabled: false } }
				: failed(found.failure);
		},
		// Counted on the timeline only, as the photos are listed; Immich's default adds the archive.
		timelineMonths: () =>
			ask(
				`/api/timeline/buckets?${new URLSearchParams({ visibility: 'timeline' })}`,
				json(readTimelineMonths)
			),
		albums: () => ask('/api/albums', json(readAlbums)),
		albumAssets: (albumId, limit, cursor) => {
			if (!isImmichId(albumId)) return Promise.resolve(failed('notFound'));
			// An album Immich no longer has makes the search answer 400, like a person's.
			return ask('/api/search/metadata', json(readAssetPage), true, {
				filter: { albumIds: { any: [albumId] }, ...TIMELINE_IMAGES },
				orderBy: { field: 'localDateTime', direction: 'asc' },
				size: limit,
				...(cursor === null ? {} : { cursor })
			});
		},
		timelinePhoto: async (assetId) => {
			if (!isImmichId(assetId)) return failed('notFound');
			const found = await ask('/api/search/metadata', json(readAssetPage), false, {
				filter: { id: { eq: assetId }, ...TIMELINE_IMAGES },
				size: 1
			});
			if (!found.ok) return found;
			const [photo] = found.value.assets;
			return photo ? { ok: true, value: photo } : failed('notFound');
		},
		assetImage: (assetId: string, size: ImmichImageSize) => {
			if (!isImmichId(assetId)) return Promise.resolve(failed('notFound'));
			return ask(`/api/assets/${assetId}/thumbnail?${new URLSearchParams({ size })}`, image, true);
		}
	};
}
