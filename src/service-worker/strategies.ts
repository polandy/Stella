/// <reference lib="webworker" />

import { version } from '$app/env';
import {
	OFFLINE_FALLBACK_PATH,
	SHARE_PATH,
	isPageData,
	patienceFor,
	purgedAtSignOut
} from '#lib/pwa/cache-policy.js';
import { sessionRefused } from '#lib/pwa/member-binding.js';
import { keepShare, shareFrom } from '#lib/pwa/share-store.js';
import { endSession } from './device';
import { keepCopy } from './keep';
import { isReachable, noteAnswered, noteReachability, noteServed, sendMark } from './reachability';
import { PAGES, SHELL, describe, worker } from './scope';

/** Throw away every page this device is holding; the shell stays (`purgedAtSignOut`). */
export async function purgeCaches(): Promise<void> {
	const purged = purgedAtSignOut(await caches.keys(), version);
	await Promise.all(purged.map((name) => caches.delete(name)));
}

/** The page shown when nothing else can be, kept with the shell since the build was installed. */
async function offlinePage(): Promise<Response | undefined> {
	return (await caches.open(SHELL)).match(OFFLINE_FALLBACK_PATH);
}

/** Empty the device for a refused session; the worker is kept alive while it runs, and a failure is logged, never thrown into the response. */
export function endRefusedSession(keepAlive: (work: Promise<void>) => void): void {
	const work = endSession().catch((error: unknown) =>
		console.error('sign-out purge failed', error)
	);
	try {
		keepAlive(work);
	} catch {
		// The event has finished (a late answer); the purge still runs.
	}
}

/** Resolves with null once `ms` have passed. */
function silence(ms: number): Promise<null> {
	return new Promise((resolve) => setTimeout(() => resolve(null), ms));
}

/** Ask the network within `patienceFor`; null on failure or silence, and a late answer still reaches `onAnswer` to refresh the copy. */
export async function networkWithin(
	request: Request,
	hasCopy: boolean,
	onAnswer: (response: Response) => void = () => {},
	keepAlive: (work: Promise<void>) => void = () => {}
): Promise<Response | null> {
	const sentAt = sendMark();
	const network = fetch(request).then((response) => {
		noteAnswered(sentAt);
		// An expired session or a removed member: whatever this device kept is not theirs to read any more.
		if (sessionRefused(response.status)) endRefusedSession(keepAlive);
		onAnswer(response);
		return response;
	});
	const patience = patienceFor({ reachable: isReachable(), hasCopy });
	const answer = await Promise.race([network, silence(patience)]).catch(() => null);
	if (!answer) {
		// Silence or failure alike: the network is not answering, whatever the device believes.
		network.catch(() => {});
		noteReachability(false);
	}
	return answer;
}

/** Network first, keeping a copy under `key`, falling back to it when the network does not answer. */
export async function networkFirst(event: FetchEvent, key: string): Promise<Response> {
	const { request } = event;
	const cache = await caches.open(PAGES);
	const cached = await cache.match(key);
	const pageData = isPageData(describe(request));
	const response = await networkWithin(
		request,
		cached !== undefined,
		(answer) => {
			// Only a plain success is kept: a sign-in redirect is momentary and a cached error would outlive the error.
			void keepCopy(cache, key, answer.clone(), pageData);
		},
		(work) => event.waitUntil(work)
	);
	if (response) {
		noteServed(event, null);
		return response;
	}
	if (cached) {
		noteServed(event, cached);
		return cached;
	}

	noteServed(event, null);
	const fallback = await offlinePage();
	if (fallback && request.mode === 'navigate') return fallback;
	// A page's data failing is what sends SvelteKit to the whole page, which lands above.
	return Response.error();
}

/** A share is kept and the sheet opened, reachable or not; a 303 so the sheet is a cacheable GET and a reload does not repost. */
export async function takeShare(request: Request): Promise<Response> {
	const share = shareFrom(await request.formData(), crypto.randomUUID(), Date.now());
	await keepShare(share);
	const sheet = new URL(SHARE_PATH, worker.location.origin);
	sheet.searchParams.set('pending', share.id);
	return Response.redirect(sheet.href, 303);
}

/** A never-kept page from the network, else the kept page it asks something of (`standInFor`); nothing is cached here. */
export async function networkOrStandIn(event: FetchEvent, standIn: string): Promise<Response> {
	const cache = await caches.open(PAGES);
	const kept = await cache.match(standIn);
	const response = await networkWithin(event.request, kept !== undefined, undefined, (work) =>
		event.waitUntil(work)
	);
	noteServed(event, response ? null : (kept ?? null));
	if (response) return response;
	return kept ?? (await offlinePage()) ?? Response.error();
}
