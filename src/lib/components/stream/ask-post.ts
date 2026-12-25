import { deserialize } from '$app/forms';
import { askOutcomeOf, type AskOutcome } from '#lib/assistant/ask-answer.js';
import { ACTION_HEADER } from '#lib/undo/submit-action.js';

// An adapter read by `askOutcomeOf`; a broken round trip fails without words, for the composer to say (docs/dev/02 §2.28.8).
export async function postAsk(question: string, signal: AbortSignal): Promise<AskOutcome> {
	const body = new FormData();
	body.set('question', question);
	try {
		const response = await fetch('/?/ask', {
			method: 'POST',
			body,
			headers: { [ACTION_HEADER]: 'true' },
			signal
		});
		return askOutcomeOf(deserialize(await response.text()));
	} catch {
		return { kind: 'failed', message: null };
	}
}
