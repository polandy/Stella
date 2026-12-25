import type { Visibility } from '#lib/server/access/visibility.js';

// The finder's gifts, to-dos and moments while typing (docs/dev/02 §2.9): one request at a time, the newest query wins.

export interface QuickHit {
	id: string;
	href: string;
	title: string;
	line: string;
}

/** A moment says whether its words are veiled on screen (docs/dev/02 §2.10.1). */
export interface QuickMoment extends QuickHit {
	visibility: Visibility;
}

export interface QuickHitLists {
	gifts: QuickHit[];
	todos: QuickHit[];
	moments: QuickMoment[];
}

export interface QuickState {
	q: string;
	status: 'idle' | 'loading' | 'ready' | 'failed';
	hits: QuickHitLists;
}

/** Below this the query is too short to be worth a request. */
export const QUICK_MIN_LENGTH = 2;

export const noQuickHits = (): QuickHitLists => ({ gifts: [], todos: [], moments: [] });

export const quickState = (q: string, status: QuickState['status']): QuickState => ({
	q,
	status,
	hits: noQuickHits()
});

export interface QuickHitsDeps {
	/** Injected so a test answers without a network. */
	fetch: (url: string, init?: RequestInit) => Promise<Response>;
	onChange: (state: QuickState) => void;
	/** Whether the device is online; offline nothing is sent and the finder says so. */
	online?: () => boolean;
}

export function quickHits(deps: QuickHitsDeps): { ask(q: string): void; cancel(): void } {
	let controller: AbortController | null = null;
	let current = 0;

	function stop() {
		controller?.abort();
		controller = null;
		current += 1;
	}

	return {
		ask(raw) {
			stop();
			const q = raw.trim();
			if (q.length < QUICK_MIN_LENGTH) return deps.onChange(quickState(q, 'idle'));
			if (deps.online && !deps.online()) return deps.onChange(quickState(q, 'failed'));
			const mine = current;
			const request = new AbortController();
			controller = request;
			deps.onChange(quickState(q, 'loading'));
			void (async () => {
				try {
					const res = await deps.fetch(`/search/quick?q=${encodeURIComponent(q)}`, {
						signal: request.signal
					});
					if (!res.ok) throw new Error(`Quick search answered ${res.status}.`);
					const hits: QuickHitLists = await res.json();
					if (mine === current) deps.onChange({ q, status: 'ready', hits });
				} catch {
					if (mine === current) deps.onChange(quickState(q, 'failed'));
				}
			})();
		},
		cancel: stop
	};
}
