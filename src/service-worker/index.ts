/// <reference types="@sveltejs/kit" />
/// <reference lib="webworker" />

// The offline shell (docs/dev/02 §2.18): a thin adapter, every decision is `#lib/pwa/cache-policy.js`; assets cache-first, the rest network-first, then the copy, then the offline page.

import { assets, immutable } from '$app/manifest';
import {
	OFFLINE_FALLBACK_PATH,
	cacheKeyFor,
	endsTheSession,
	isPageData,
	isShareArrival,
	isStellaCache,
	standInFor,
	verdictFor
} from '#lib/pwa/cache-policy.js';
import { readAnnouncedMember } from '#lib/pwa/member-binding.js';
import { ASK_REACHABILITY, readCheck } from '#lib/pwa/reachability.js';
import { bindMember, endSession } from './device';
import { keepAhead, refreshPeople } from './people-ahead';
import { checkReachability, reportFor } from './reachability';
import { PAGES, SHELL, describe, worker } from './scope';
import { networkFirst, networkOrStandIn, networkWithin, takeShare } from './strategies';

/** The build's own output plus `static/` — immutable, and enough to paint a shell. */
const PRECACHED = [...immutable, ...assets].map(({ path }) => `/${path}`);

/** Everything precached, as a set, so a lookup does not scan the list on every fetch. */
const PRECACHED_PATHS = new Set(PRECACHED);

worker.addEventListener('install', (event) => {
	event.waitUntil(
		(async () => {
			const cache = await caches.open(SHELL);
			await cache.addAll(PRECACHED);
			// Fetched now while connected: the one page useless unless cached beforehand.
			await cache.add(OFFLINE_FALLBACK_PATH);
			await worker.skipWaiting();
		})()
	);
});

worker.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			// A new build starts from empty caches, never mixing its shell with old pages.
			const stale = (await caches.keys()).filter(
				(name) => isStellaCache(name) && name !== SHELL && name !== PAGES
			);
			await Promise.all(stale.map((name) => caches.delete(name)));
			await worker.clients.claim();
			// The pages already open were asked for by the previous worker, into a cache now gone.
			await keepAhead();
		})()
	);
});

worker.addEventListener('message', (event) => {
	// A fresh page asks, as the report was likely sent while it loaded.
	if (event.data === ASK_REACHABILITY) {
		const source = event.source;
		if (source && 'id' in source) source.postMessage(reportFor(source.id));
		// A page opening is also the moment to keep what should be there before it is read.
		event.waitUntil(keepAhead().then(refreshPeople));
	}
	const member = readAnnouncedMember(event.data);
	if (member) event.waitUntil(bindMember(member));
	const check = readCheck(event.data);
	if (check) event.waitUntil(checkReachability(check.deviceOnline ?? worker.navigator.onLine));
});

worker.addEventListener('fetch', (event) => {
	const { request } = event;
	const described = describe(request);

	if (endsTheSession(described)) {
		// Awaited alongside the request, so the pages are gone even if the browser closes on the way back.
		event.waitUntil(endSession());
		return;
	}

	if (isShareArrival(described)) {
		event.respondWith(takeShare(request));
		return;
	}

	if (request.method !== 'GET') return;

	const url = new URL(request.url);
	if (url.origin === worker.location.origin && PRECACHED_PATHS.has(url.pathname)) {
		event.respondWith(
			caches.open(SHELL).then(async (cache) => (await cache.match(url.pathname)) ?? fetch(request))
		);
		return;
	}

	if (verdictFor(described) === 'keep') {
		event.respondWith(networkFirst(event, cacheKeyFor(described)));
		return;
	}

	const standIn = standInFor(described);
	if (standIn) {
		event.respondWith(networkOrStandIn(event, standIn));
		return;
	}

	// A page's data that is never kept — a filter, a search — still must not wait on silence.
	if (isPageData(described)) {
		event.respondWith(
			networkWithin(request, false).then((response) => response ?? Response.error())
		);
	}
});
