import { fail } from '@sveltejs/kit';
import {
	AssistantAnswerUnreadableError,
	AssistantUnreachableError
} from '#lib/server/domain/assistant/ports.js';
import { translator } from '#lib/server/i18n/say.js';

// A model that is off or babbling is said in the reader's language with the member's text left in place (docs/dev/02 §2.28); anything else is a fault and thrown.
export function assistantFailure(err: unknown, locals: App.Locals, browser: AbortSignal) {
	// The browser gave up: nobody reads the answer, and nothing went wrong.
	if (browser.aborted && err === browser.reason) return fail(499);
	if (err instanceof AssistantUnreachableError)
		return fail(503, { assistantError: err.phrase(translator(locals)) });
	if (err instanceof AssistantAnswerUnreadableError)
		return fail(502, { assistantError: err.phrase(translator(locals)) });
	throw err;
}
