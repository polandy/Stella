// What the composer says while the model answers (docs/dev/02 §2.28.1): at first that it reads, after a few seconds also how long Stella waits.

import type { AssistantSummary } from './settings';

/** After this long a member starts to wonder; the status line then names the time limit. */
export const SLOW_HINT_AFTER_MS = 5000;

/** How the wait reads after `elapsedMs`; `limit` is the setting's seconds, named once it is slow. */
export interface Waiting {
	slow: boolean;
	limit: number;
}

/** Reads a wait of `elapsedMs`; a negative one (a clock set back) counts as none. */
export function waitingOf(elapsedMs: number, limitSeconds: number): Waiting {
	return { slow: Math.max(0, elapsedMs) >= SLOW_HINT_AFTER_MS, limit: limitSeconds };
}

/** One answer's limit: the household's setting, or `fallback` for the demo and no assistant. */
export function limitSecondsOf(summary: AssistantSummary | null, fallback: number): number {
	return summary?.mode === 'http' ? summary.timeoutSeconds : fallback;
}
