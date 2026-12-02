/// <reference lib="webworker" />

import { holdsPageData } from '#lib/pwa/cache-policy.js';
import { isStorageFull, mediaToEvict } from '#lib/pwa/storage-full.js';
import { isOwnAnswer, worker } from './scope';

/** Keep `response` if it is Stella's own answer, and for page data the page, not a lapsed session's 200 redirect; false when not kept. */
export async function keepCopy(
	cache: Cache,
	key: string,
	response: Response,
	pageData: boolean
): Promise<boolean> {
	if (!isOwnAnswer(response) || !response.ok) return false;
	if (pageData && !holdsPageData(await response.clone().text())) return false;
	return put(cache, key, response);
}

/** The one write to the pages cache: a full device drops its oldest photos and retries once; still full returns false, any other failure throws. */
export async function put(cache: Cache, key: string, response: Response): Promise<boolean> {
	const spare = response.clone();
	try {
		await cache.put(key, response);
		return true;
	} catch (error) {
		if (!isStorageFull(error)) throw error;
	}
	await makeRoom(cache);
	try {
		await cache.put(key, spare);
		return true;
	} catch (error) {
		if (!isStorageFull(error)) throw error;
		return false;
	}
}

/** Delete the oldest kept photos (`mediaToEvict`); they are fetched again when next seen. */
async function makeRoom(cache: Cache): Promise<void> {
	const kept = await Promise.all(
		(await cache.keys()).map(async (request) => ({
			key: request.url,
			date: (await cache.match(request))?.headers.get('date') ?? null
		}))
	);
	await Promise.all(mediaToEvict(kept, worker.location.origin).map((key) => cache.delete(key)));
}
