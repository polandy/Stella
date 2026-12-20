import { deserialize } from '$app/forms';
import { sortOutcomeOf, type SortOutcome } from '#lib/assistant/outcome.js';
import { ACTION_HEADER } from '#lib/undo/submit-action.js';

// An adapter read by `sortOutcomeOf`; a broken round trip fails without words, for the composer to say, and one the member cancelled is no failure (docs/dev/02 §2.28).
export async function postSortItOut(
	text: string,
	named: readonly string[],
	signal: AbortSignal
): Promise<SortOutcome> {
	const body = new FormData();
	body.set('text', text);
	for (const id of named) body.append('named', id);
	try {
		const response = await fetch('/?/sortItOut', {
			method: 'POST',
			body,
			headers: { [ACTION_HEADER]: 'true' },
			signal
		});
		return sortOutcomeOf(deserialize(await response.text()));
	} catch {
		return signal.aborted ? { kind: 'cancelled' } : { kind: 'failed', message: null };
	}
}
