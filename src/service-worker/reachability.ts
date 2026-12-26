/// <reference lib="webworker" />

import { isPageData, keptAt } from '#lib/pwa/cache-policy.js';
import {
	PROBE_PATH,
	REPORT_REACHABILITY,
	standingFromCheck,
	standingFromRetry,
	type ReachabilityReport,
	type Standing
} from '#lib/pwa/reachability.js';
import { describe, fetchAhead, worker } from './scope';

// What the last request proved; a phone on mobile data is online but out of reach, so only the worker knows.
let standing: Standing = 'reachable';

/** Where things stand, as the last request left them. */
export const currentStanding = (): Standing => standing;

/** Whether the last request reached Stella. */
export const isReachable = (): boolean => standing === 'reachable';

// When each window's page was kept, null once Stella answered; per client as windows differ, never pruned as a navigating window is not yet open.
const keptAtByClient = new Map<string, number | null>();

/** What to tell the window `clientId` about where things stand. */
export function reportFor(clientId: string): ReachabilityReport {
	return {
		type: REPORT_REACHABILITY,
		reachable: isReachable(),
		keptAt: keptAtByClient.get(clientId) ?? null,
		signInNeeded: standing === 'signIn'
	};
}

/** Tell every open page where things stand, so the offline banner matches reality. */
async function report(): Promise<void> {
	const clients = await worker.clients.matchAll({ type: 'window' });
	for (const client of clients) client.postMessage(reportFor(client.id));
}

/** Record where `event`'s answer came from: a whole page's window asks once loaded, a data answer's open window is told now. */
export function noteServed(event: FetchEvent, kept: Response | null): void {
	// A photo is part of the page, not the page: its age is not what the line reports.
	const isPage = event.request.mode === 'navigate' || isPageData(describe(event.request));
	if (!isPage) return;
	const stamp = kept ? keptAt(kept.headers.get('date')) : null;
	const clientId = event.request.mode === 'navigate' ? event.resultingClientId : event.clientId;
	if (!clientId) return;
	keptAtByClient.set(clientId, stamp);
	if (event.request.mode === 'navigate') return;
	void worker.clients.get(clientId).then((client) => client?.postMessage(reportFor(clientId)));
}

/** Counts offline reports, so an in-flight answer from before the drop cannot mark Stella reachable again. */
let deviceWentOffline = 0;

/** The mark a request takes when sent, to hand back to `noteAnswered` once it is answered. */
export const sendMark = (): number => deviceWentOffline;

/** Record what a request turned out to prove, and tell the pages only when it changed. */
export function noteStanding(now: Standing): void {
	if (now === standing) return;
	standing = now;
	void report();
}

/** Record what an answer proved about a request sent when `sentAt` was `deviceWentOffline`. */
export function noteAnswered(sentAt: number, now: Standing): void {
	if (sentAt === deviceWentOffline) noteStanding(now);
}

/** Tell a login proxy's redirect to another host from a lost network, which fail alike: ask for `url` again without following. */
export async function settleFailure(url: string): Promise<void> {
	const sentAt = sendMark();
	noteAnswered(sentAt, standingFromRetry(await fetchAhead(url, { redirect: 'manual' })));
}

/** The check under way, so a burst of events (offline, then hidden, then shown) asks once. */
let reachabilityCheck: Promise<void> | null = null;

/** Probe Stella without waiting for a request; a device without network settles it at once and does not join a running probe. */
export function checkReachability(deviceOnline: boolean): Promise<void> {
	if (!deviceOnline) {
		deviceWentOffline += 1;
		// A probe under way answers for the network as it was: the next check starts its own.
		reachabilityCheck = null;
		noteStanding(standingFromCheck({ deviceOnline, answer: null }));
		return Promise.resolve();
	}
	if (reachabilityCheck) return reachabilityCheck;
	const check = probe().finally(() => {
		if (reachabilityCheck === check) reachabilityCheck = null;
	});
	reachabilityCheck = check;
	return check;
}

async function probe(): Promise<void> {
	const sentAt = sendMark();
	const response = await fetchAhead(PROBE_PATH, { redirect: 'manual' });
	const answer = response && {
		ok: response.ok,
		status: response.status,
		type: response.type,
		redirected: response.redirected,
		headers: response.headers,
		body: await response.json().catch(() => null)
	};
	const now = standingFromCheck({ deviceOnline: true, answer });
	if (now === 'offline') noteStanding(now);
	else noteAnswered(sentAt, now);
}
