import { keptAt } from './cache-policy';

// Storage running out under kept pages (docs/dev/02 §2.18); `src/service-worker/keep.ts` does the deleting.

/** One kept response: its key, and the `date` it was kept with. */
export interface KeptEntry {
	key: string;
	date: string | null;
}

/** Whether a cache write failed because the origin's storage quota is spent. */
export function isStorageFull(error: unknown): boolean {
	return error instanceof DOMException && error.name === 'QuotaExceededError';
}

/** How much of the kept photos one eviction gives up: enough to make room for a while. */
const EVICTED_SHARE = 1 / 4;

/** Kept photos to delete so a write fits: the oldest quarter, at least one, unknown age first; photos only, as they are refetched when seen. */
export function mediaToEvict(kept: readonly KeptEntry[], origin: string): string[] {
	const media = kept.filter(({ key }) => {
		const url = new URL(key);
		return url.origin === origin && url.pathname.startsWith('/media/');
	});
	const age = ({ date }: KeptEntry) => keptAt(date) ?? 0;
	const oldestFirst = media.toSorted((a, b) => age(a) - age(b));
	const count = Math.max(1, Math.ceil(media.length * EVICTED_SHARE));
	return oldestFirst.slice(0, count).map(({ key }) => key);
}
