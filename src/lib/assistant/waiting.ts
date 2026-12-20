// What the composer says while *Sort it out* waits for the model (docs/dev/02 §2.28.1): at first that it reads, after a few seconds also that a local model is slow and how long it has been.

/** After this long a member starts to wonder; the status line then says a local model can take up to a minute. */
export const SLOW_HINT_AFTER_MS = 5000;

const MS_PER_SECOND = 1000;

/** How the wait reads after `elapsedMs`: `seconds` whole, shown only once it is slow. */
export interface SortWaiting {
	slow: boolean;
	seconds: number;
}

/** Reads a wait of `elapsedMs`; a negative one (a clock set back) counts as none. */
export function sortWaiting(elapsedMs: number): SortWaiting {
	const elapsed = Math.max(0, elapsedMs);
	return { slow: elapsed >= SLOW_HINT_AFTER_MS, seconds: Math.floor(elapsed / MS_PER_SECOND) };
}
