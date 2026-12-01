import { deserialize } from '$app/forms';
import { sortOutcomeOf, type SortOutcome } from '#lib/assistant/outcome.js';
import { ACTION_HEADER } from '#lib/undo/submit-action.js';

/*
 * *Sort it out* (docs/dev/02 §2.28): the composer's text and the people it already links, posted
 * to Home's action. An adapter: what came back is read by `sortOutcomeOf`, and a round trip
 * that broke off fails without words, for the composer to say in its own.
 */
export async function postSortItOut(text: string, named: readonly string[]): Promise<SortOutcome> {
	const body = new FormData();
	body.set('text', text);
	for (const id of named) body.append('named', id);
	try {
		const response = await fetch('/?/sortItOut', {
			method: 'POST',
			body,
			headers: { [ACTION_HEADER]: 'true' }
		});
		return sortOutcomeOf(deserialize(await response.text()));
	} catch {
		return { kind: 'failed', message: null };
	}
}
