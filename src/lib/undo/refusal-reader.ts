import { deserialize } from '$app/forms';
import { refusalMessage } from './refusal';
import { ActionFailedError } from './submit-action';

/** The reason a refused removal carried, or null when it carried none (a network error, a bare 400). */
export function refusalOf(error: unknown): string | null {
	if (!(error instanceof ActionFailedError) || !error.answer) return null;
	const answer = deserialize(error.answer);
	return answer.type === 'failure' ? refusalMessage(answer.data) : null;
}
