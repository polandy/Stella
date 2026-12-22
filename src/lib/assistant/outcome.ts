import type { SortedOut } from './proposals';

// The proposals, or why not in the server's words, without words when the round trip failed (docs/dev/02 §2.28.4).

export type SortOutcome =
	| { kind: 'sorted'; sorted: SortedOut }
	| { kind: 'failed'; message: string | null }
	/** The member cancelled the wait: nothing to say. */
	| { kind: 'cancelled' };

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null;

/** `result` is the action's answer as SvelteKit's `deserialize` reads it. */
export function sortOutcomeOf(result: { type: string; data?: unknown }): SortOutcome {
	const data = isRecord(result.data) ? result.data : {};
	const sorted = data.sorted;
	if (
		result.type === 'success' &&
		isRecord(sorted) &&
		Array.isArray(sorted.people) &&
		Array.isArray(sorted.proposals) &&
		Array.isArray(sorted.notYet)
	)
		return { kind: 'sorted', sorted: sorted as unknown as SortedOut };
	const message = result.type === 'failure' ? data.assistantError : null;
	return { kind: 'failed', message: typeof message === 'string' ? message : null };
}
