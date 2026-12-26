import type { OutboxItem, OutboxState } from './outbox';

// A command Stella keeps failing on (docs/dev/02 §2.18.1) gets *stuck* after a few rounds: not resent and no longer blocking, until the member edits or discards it.

/** Failed rounds after which an item stops being sent on its own. */
export const STUCK_AFTER_FAILURES = 5;

/** Failures closer than this count once, so a short outage does not use up an item's tries. */
export const FAILURE_SPACING_MS = 60_000;

/** `item` after Stella failed on it at `now`: counted, and stuck once it has failed often enough. */
export function failedAt(item: OutboxItem, now: number): OutboxItem {
	const counts = item.lastFailedAt === undefined || now - item.lastFailedAt >= FAILURE_SPACING_MS;
	const attempts = (item.attempts ?? 0) + (counts ? 1 : 0);
	const counted: OutboxItem = {
		...item,
		attempts,
		lastFailedAt: counts ? now : item.lastFailedAt,
		unanswered: true
	};
	return { ...counted, state: restingState(counted) };
}

/** `item` with no failure counted: what it sends next has not been tried yet. */
export function uncounted({
	attempts: _attempts,
	lastFailedAt: _failedAt,
	...item
}: OutboxItem): OutboxItem {
	return item;
}

/** Where an item rests when nothing is being done with it: refused, stuck, or waiting. */
export function restingState(item: OutboxItem): OutboxState {
	if (item.reason !== null) return 'refused';
	return (item.attempts ?? 0) >= STUCK_AFTER_FAILURES ? 'stuck' : 'pending';
}
