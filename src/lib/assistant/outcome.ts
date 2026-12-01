import type { SortedOut } from './proposals';

/*
 * What came back from Home's `?/sortItOut` (docs/dev/02 §2.28.4): the proposals, or why not in
 * the server's words — and without words when the round trip itself failed, for the composer to
 * say in its own. Pure.
 */

export type SortOutcome =
	{ kind: 'sorted'; sorted: SortedOut } | { kind: 'failed'; message: string | null };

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
		Array.isArray(sorted.proposals)
	)
		return { kind: 'sorted', sorted: sorted as unknown as SortedOut };
	const message = result.type === 'failure' ? data.assistantError : null;
	return { kind: 'failed', message: typeof message === 'string' ? message : null };
}
