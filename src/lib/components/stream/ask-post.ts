import { deserialize } from '$app/forms';
import { askOutcomeOf, type AskOutcome } from '#lib/assistant/ask-answer.js';
import { ACTION_HEADER } from '#lib/undo/submit-action.js';

/*
 * *Ask* (docs/dev/02 §2.28.8): the question posted to Home's action. An adapter: what came back
 * is read by `askOutcomeOf`, and a round trip that broke off fails without words, for the
 * composer to say in its own.
 */
export async function postAsk(question: string): Promise<AskOutcome> {
	const body = new FormData();
	body.set('question', question);
	try {
		const response = await fetch('/?/ask', {
			method: 'POST',
			body,
			headers: { [ACTION_HEADER]: 'true' }
		});
		return askOutcomeOf(deserialize(await response.text()));
	} catch {
		return { kind: 'failed', message: null };
	}
}
