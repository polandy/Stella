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
import { loginAsked } from '#lib/pwa/reachability.js';
import { keepShare, shareFrom } from '#lib/pwa/share-store.js';
import { endSession } from './device';
import { keepCopy } from './keep';
import {
	checkReachability,
	currentStanding,
	isReachable,
	noteAnswered,
	noteServed,
	noteStanding,
	sendMark,
	settleFailure
} from './reachability';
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

/** Empty the device for a refused session; a failure is logged, never thrown into the response. */
export function endRefusedSession(keepAlive: (work: Promise<void>) => void): void {
	keepAlive(endSession().catch((error: unknown) => console.error('sign-out purge failed', error)));
}

/** Keep the worker alive for `work` while `event` still can; after a late answer the work runs all the same. */
function keepAliveFor(event: FetchEvent, work: Promise<void>): void {
	try {
		event.waitUntil(work);
	} catch {
		// The event has finished.
	}
}

/** Resolves with null once `ms` have passed. */
function silence(ms: number): Promise<null> {
	return new Promise((resolve) => setTimeout(() => resolve(null), ms));
}

/** Record what `response` proved: Stella's own refusal empties the device, a login proxy's answer empties nothing. */
function noteAnswer(event: FetchEvent, response: Response, sentAt: number): void {
	if (response.type === 'opaqueredirect') {
		// A page load's redirect is Stella's own or a login proxy's; the browser follows it, so only a kept page needs to know.
		if (!isReachable()) keepAliveFor(event, checkReachability(true));
		return;
	}
	noteAnswered(sentAt, loginAsked(response) ? 'signIn' : 'reachable');
	// An expired session or a removed member: whatever this device kept is not theirs to read any more.
	if (sessionRefused(response)) endRefusedSession((work) => keepAliveFor(event, work));
}

/** Ask the network within `patienceFor`; null on failure or silence, and a late answer still reaches `onAnswer` to refresh the copy. */
export async function networkWithin(
	event: FetchEvent,
	hasCopy: boolean,
	onAnswer: (response: Response) => void = () => {}
): Promise<Response | null> {
	const { request } = event;
	const isNavigation = request.mode === 'navigate';
	const sentAt = sendMark();
	const network = fetch(request).then(
		(response) => {
			noteAnswer(event, response, sentAt);
			onAnswer(response);
			return response;
		},
		() => {
			// A page load is never failed by a redirect, so there it is the network.
			if (isNavigation) noteStanding('offline');
			else keepAliveFor(event, settleFailure(request.url));
			return null;
		}
	);
	const patience = patienceFor({ standing: currentStanding(), hasCopy, isNavigation });
	let silent = false;
	const answer = await Promise.race([
		network,
		silence(patience).then((nothing) => {
			silent = true;
			return nothing;
		})
	]);
	// No patience proves nothing; waiting in vain does, whatever the device believes.
	if (silent && patience > 0) noteStanding('offline');
	// A page load shows a login proxy's own answer; page data and photos have no use for it.
	return answer && !isNavigation && loginAsked(answer) ? null : answer;
}

/** Network first, keeping a copy under `key`, falling back to it when the network does not answer. */
export async function networkFirst(event: FetchEvent, key: string): Promise<Response> {
	const { request } = event;
	const cache = await caches.open(PAGES);
	const cached = await cache.match(key);
	const pageData = isPageData(describe(request));
	const response = await networkWithin(event, cached !== undefined, (answer) => {
		// Only a plain success is kept: a sign-in redirect is momentary and a cached error would outlive the error.
		void keepCopy(cache, key, answer.clone(), pageData);
	});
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
	const response = await networkWithin(event, kept !== undefined);
	noteServed(event, response ? null : (kept ?? null));
	if (response) return response;
	return kept ?? (await offlinePage()) ?? Response.error();
}
