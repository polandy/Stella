import { TranslatableError } from '../../../i18n/translatable';
import { phrase } from '../../../i18n/phrase';

/*
 * What the assistant needs from a language model (docs/dev/04 §4.4): one JSON answer to one
 * prompt. The answer is `unknown` on purpose — a small local model may drift from the schema,
 * so the domain reads it (`readAnswer`) rather than trusting the adapter's type.
 */

export interface CompletionRequest {
	system: string;
	user: string;
	/** The JSON schema the answer is asked to follow, as structured output. */
	schema: object;
}

export interface LanguageModel {
	/** The model's answer, parsed from JSON; throws `AssistantUnreachableError` when it gives none. */
	complete(request: CompletionRequest): Promise<unknown>;
}

/** The model could not be asked, or did not answer in time; the member's text stays. */
export class AssistantUnreachableError extends TranslatableError {
	constructor(readonly reason: string) {
		super(phrase('assistant.error.unreachable'), 'AssistantUnreachableError');
	}
}

/** The model answered, but nothing that reads as suggestions. */
export class AssistantAnswerUnreadableError extends TranslatableError {
	constructor() {
		super(phrase('assistant.error.unreadable'), 'AssistantAnswerUnreadableError');
	}
}
