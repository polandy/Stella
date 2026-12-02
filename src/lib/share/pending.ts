// Waits between the worker taking it and the sheet saving it; an unfinished one must not hold its photos for ever (docs/dev/02 §2.18.3).

/** How long an unfinished share is kept: long enough to come back to it, short enough to forget. */
export const PENDING_SHARE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** The ids of the shares older than that at `now`. */
export function stalePendingShares(
	shares: readonly { id: string; savedAt: number }[],
	now: number
): string[] {
	return shares.filter((share) => now - share.savedAt > PENDING_SHARE_MAX_AGE_MS).map((s) => s.id);
}
