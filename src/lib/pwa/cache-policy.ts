// What a device may keep (docs/dev/02 §2.18): only what is re-read offline, nothing about the session or a moment, all of it gone on sign-out.

import { IMMICH_MEDIA_PATH } from '../immich/media-url';
import type { Standing } from './reachability';

/** Everything the policy needs to know about a request. */
export interface CacheableRequest {
	method: string;
	/** The absolute request URL. */
	url: string;
	/** The origin Stella is served from. */
	origin: string;
	/** Whether the browser is fetching a whole page rather than something inside one. */
	isNavigation: boolean;
}

/** Whether a response may be written to, and later served from, the cache. */
export type CacheVerdict = 'keep' | 'skip';

/** The page shown when a request cannot be answered from the network or the cache. */
export const OFFLINE_FALLBACK_PATH = '/offline';

/** Prefix every cache Stella owns shares, so `purgeCaches` can recognise its own. */
const CACHE_PREFIX = 'stella-';

/** Answers only true at the instant they are given (the manifest is language-dependent); a cached one would state something no longer so. */
const NEVER_CACHED = [
	'/login',
	'/logout',
	'/setup',
	'/healthz',
	'/locale',
	'/manifest.webmanifest',
	// The import and export screens report on a run: replayed from a cache they would
	// describe work that is not happening.
	'/settings/import',
	'/settings/export',
	// Immich media, the faces strip and *Find your people* (Immich's names, counts and signed faces) are never kept: Immich may delete or lock them away, and the device keeps no copy (docs/dev/04 ADR-099).
	IMMICH_MEDIA_PATH,
	'/settings/immich'
];

/** The share sheet, and where the phone posts what another app shares (docs/dev/02 §2.18.3). */
export const SHARE_PATH = '/share';

/** Whether `request` is a share arriving from another app; the worker keeps it and opens the sheet, reachable or not. */
export function isShareArrival(request: CacheableRequest): boolean {
	if (request.method !== 'POST') return false;
	const url = new URL(request.url);
	return url.origin === request.origin && url.pathname === SHARE_PATH;
}

/** Kept as soon as a page opens in reach, since every update starts from an empty cache (docs/dev/02 §2.18). */
export const KEPT_AHEAD: readonly string[] = [
	'/',
	'/contacts',
	'/circles',
	'/settings',
	SHARE_PATH
];

/** When a kept copy was fetched, from its `Date` header; null when missing or unreadable, so no age is made up. */
export function keptAt(dateHeader: string | null): number | null {
	if (!dateHeader) return null;
	const time = Date.parse(dateHeader);
	return Number.isNaN(time) ? null : time;
}

/** The queries a photo's smaller sizes are asked for with (`thumbnailUrl`, `viewUrl`). */
const PHOTO_SIZE_QUERIES: readonly string[] = ['?thumb', '?view'];

/** Whether `path` is one of `NEVER_CACHED`, or something beneath it. */
function isVolatile(path: string): boolean {
	return NEVER_CACHED.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

// An in-app link fetches only `<page>/__data.json`, so that is kept too; the layout mask varies with the origin and is no part of the key.
const DATA_SUFFIX = '/__data.json';
const INVALIDATED_PARAM = 'x-sveltekit-invalidated';
const TRAILING_SLASH_PARAM = 'x-sveltekit-trailing-slash';

/** The page `url` fetches the data of, or null when it is not a page's data. */
function dataPageOf(url: URL): string | null {
	if (!url.pathname.endsWith(DATA_SUFFIX)) return null;
	return url.pathname.slice(0, -DATA_SUFFIX.length) || '/';
}

/** Whether a page's data response holds the page itself, not only the layouts around it. */
function reloadsThePage(url: URL): boolean {
	return (url.searchParams.get(INVALIDATED_PARAM) ?? '').endsWith('1');
}

/** The question a page's data asks, without SvelteKit's own bookkeeping. */
function questionOf(url: URL): string {
	const search = new URLSearchParams(url.search);
	search.delete(INVALIDATED_PARAM);
	search.delete(TRAILING_SLASH_PARAM);
	return search.toString();
}

/** How long the network gets before the device's copy is used; a lost network may never answer, and a late answer still refreshes the copy. */
export const NETWORK_PATIENCE_MS = 4000;

/** Once Stella was unreachable, a tap with a copy is answered at once while the network is still asked; without a copy, or for a page load a login proxy must answer, it gets the full wait. */
export function patienceFor(state: {
	standing: Standing;
	hasCopy: boolean;
	isNavigation: boolean;
}): number {
	if (!state.hasCopy || state.standing === 'reachable') return NETWORK_PATIENCE_MS;
	return state.standing === 'signIn' && state.isNavigation ? NETWORK_PATIENCE_MS : 0;
}

/** Whether `request` is a page's data; it must fail rather than wait on silence, so SvelteKit falls back to a whole page the worker can answer. */
export function isPageData(request: CacheableRequest): boolean {
	if (request.method !== 'GET') return false;
	const url = new URL(request.url);
	return url.origin === request.origin && dataPageOf(url) !== null;
}

/** Whether a data answer's first line is the page; a load `redirect` comes as 200 `{"type":"redirect"}` and kept would replace a good copy. */
export function holdsPageData(body: string): boolean {
	const firstLine = body.split('\n', 1)[0];
	try {
		const answer: unknown = JSON.parse(firstLine);
		return (
			typeof answer === 'object' && answer !== null && 'type' in answer && answer.type === 'data'
		);
	} catch {
		return false;
	}
}

/** What the service worker may do with the response to `request`. */
export function verdictFor(request: CacheableRequest): CacheVerdict {
	if (request.method !== 'GET') return 'skip';

	const url = new URL(request.url);
	// Another origin's response is not ours to hold, and its size is not ours to spend.
	if (url.origin !== request.origin) return 'skip';

	const dataPage = dataPageOf(url);
	if (dataPage !== null) {
		if (isVolatile(dataPage) || questionOf(url) !== '') return 'skip';
		// Kept under the page alone, so a copy without the page in it would stand in for one.
		return reloadsThePage(url) ? 'keep' : 'skip';
	}

	if (isVolatile(url.pathname)) return 'skip';

	// A query string is a question, not a page; `?thumb` and `?view` are not: they name avatar and lightbox sizes.
	const isMedia = url.pathname.startsWith('/media/');
	const isReReadable = request.isNavigation || isMedia;
	if (!isReReadable) return 'skip';
	const isPhotoSize = isMedia && PHOTO_SIZE_QUERIES.includes(url.search);
	if (url.search !== '' && url.pathname !== OFFLINE_FALLBACK_PATH && !isPhotoSize) return 'skip';

	return 'keep';
}

/** The key a response is stored under: a page's data under the page alone (see `DATA_SUFFIX`). */
export function cacheKeyFor(request: CacheableRequest): string {
	const url = new URL(request.url);
	if (dataPageOf(url) === null) return request.url;
	return `${url.origin}${url.pathname}`;
}

/** The kept page that may stand in for a never-kept `request` offline, or null; the app still reads the question from the address. */
export function standInFor(request: CacheableRequest): string | null {
	if (request.method !== 'GET' || !request.isNavigation) return null;

	const url = new URL(request.url);
	if (url.origin !== request.origin || url.search === '' || isVolatile(url.pathname)) return null;
	return url.pathname;
}

/** The route that ends a session. A POST to it is the last thing a signed-in device does. */
const SIGN_OUT_PATH = '/logout';

/** Whether this request is a sign-out; a plain form post, so passing through the worker is the only signal. */
export function endsTheSession(request: CacheableRequest): boolean {
	if (request.method !== 'POST') return false;

	const url = new URL(request.url);
	return url.origin === request.origin && url.pathname === SIGN_OUT_PATH;
}

// Two caches per build: the shell (assets, offline page, no data) survives sign-out, the pages go; both versioned, so an update starts empty.

/** The cache holding one build's precached assets and the offline page. */
export function shellCacheNameFor(version: string): string {
	return `${CACHE_PREFIX}shell-${version}`;
}

/** The cache holding the pages, page data and photos kept while one build runs. */
export function pagesCacheNameFor(version: string): string {
	return `${CACHE_PREFIX}pages-${version}`;
}

/** The caches sign-out deletes: all of Stella's but the running build's shell, which holds no household data. */
export function purgedAtSignOut(names: readonly string[], version: string): string[] {
	return names.filter((name) => isStellaCache(name) && name !== shellCacheNameFor(version));
}

/** Whether a name from `caches.keys()` belongs to Stella. */
export function isStellaCache(name: string): boolean {
	return name.startsWith(CACHE_PREFIX);
}
