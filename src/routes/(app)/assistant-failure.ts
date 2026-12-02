import { fail } from '@sveltejs/kit';
import {
	AssistantAnswerUnreadableError,
	AssistantUnreachableError
} from '#lib/server/domain/assistant/ports.js';
import { translator } from '#lib/server/i18n/say.js';

/*
 * How Home's assistant actions answer a model that is off or babbling (docs/dev/02 §2.28): said in
 * the reader's language, the member's text left where it was. Anything else is a fault and thrown.
 */
export function assistantFailure(err: unknown, locals: App.Locals) {
	if (err instanceof AssistantUnreachableError)
		return fail(503, { assistantError: err.phrase(translator(locals)) });
	if (err instanceof AssistantAnswerUnreadableError)
		return fail(502, { assistantError: err.phrase(translator(locals)) });
	throw err;
}
