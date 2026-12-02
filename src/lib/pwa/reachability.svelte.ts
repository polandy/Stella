import { browser } from '$app/env';
import { ASK_REACHABILITY, checkMessage, isReachabilityReport } from './reachability';

// One rune so the offline line, *Save for later* and the outbox never disagree; listened for at module load, and starts reachable so the server render says nothing.

let reachable = $state(true);
let keptAt = $state<number | null>(null);

if (browser && 'serviceWorker' in navigator) {
	const worker = navigator.serviceWorker;
	worker.addEventListener('message', (event: MessageEvent) => {
		if (!isReachabilityReport(event.data)) return;
		reachable = event.data.reachable;
		keptAt = event.data.keptAt ?? null;
	});
	// The report this page needed was likely sent while it was still loading, so it asks.
	void worker.ready.then(() => worker.controller?.postMessage(ASK_REACHABILITY));

	// The worker only notices on a request; these events are when the answer may change under an idle page, not a timer (docs/dev/04 §4.9).
	const check = () => worker.controller?.postMessage(checkMessage(navigator.onLine));
	window.addEventListener('offline', check);
	window.addEventListener('online', check);
	document.addEventListener('visibilitychange', () => {
		if (document.visibilityState === 'visible') check();
	});
}

/** Where things stand, as a rune. */
export const reachability = {
	get reachable(): boolean {
		return reachable;
	},
	/** When the page on screen was kept, if it came off the device and its age is known. */
	get keptAt(): number | null {
		return keptAt;
	}
};
