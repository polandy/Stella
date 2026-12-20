import { TranslatableError } from '../../../i18n/translatable';
import { phrase } from '../../../i18n/phrase';

// What the assistant needs from a language model: one JSON answer to one prompt (docs/dev/04 §4.4).

export interface CompletionRequest {
	system: string;
	user: string;
	/** The JSON schema the answer is asked to follow, as structured output. */
	schema: object;
}

export interface LanguageModel {
	/** The model's answer, parsed from JSON and `unknown` on purpose since a small model may drift from the schema (`readAnswer` reads it); throws `AssistantUnreachableError` when it gives none. */
	complete(request: CompletionRequest): Promise<unknown>;
}

/** The model could not be asked, or did not answer in time; the member's text stays. */
export class AssistantUnreachableError extends TranslatableError {
	constructor(
		readonly reason: string,
		said = phrase('assistant.error.unreachable'),
		name = 'AssistantUnreachableError'
	) {
		super(said, name);
	}
}

/** The model was asked but gave no answer within `STELLA_ASSISTANT_TIMEOUT`; said apart, so the member knows trying again may help. */
export class AssistantTimedOutError extends AssistantUnreachableError {
	constructor() {
		super('timed out', phrase('assistant.error.timedOut'), 'AssistantTimedOutError');
	}
}

/** The model answered, but nothing that reads as suggestions. */
export class AssistantAnswerUnreadableError extends TranslatableError {
	constructor() {
		super(phrase('assistant.error.unreadable'), 'AssistantAnswerUnreadableError');
	}
}
