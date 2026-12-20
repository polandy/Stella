import { TranslatableError } from '../../../i18n/translatable';
import { phrase } from '../../../i18n/phrase';
import type { ToolCall, ToolDefinition } from '../../../assistant/tools';

// What the assistant needs from a language model: one JSON answer to one prompt (docs/dev/04 §4.4).

export interface CompletionRequest {
	system: string;
	user: string;
	/** The JSON schema the answer is asked to follow, as structured output. */
	schema: object;
}

/** One message of a tool-calling conversation, in the order the model reads them. */
export type ChatMessage =
	| { role: 'system' | 'user'; content: string }
	| { role: 'assistant'; content: string | null; toolCalls: ToolCall[] }
	| { role: 'tool'; toolCallId: string; content: string };

export interface ConversationRequest {
	messages: readonly ChatMessage[];
	tools: readonly ToolDefinition[];
}

/** The model's turn: the tools it calls, and whatever it says beside them. */
export interface ModelTurn {
	content: string | null;
	toolCalls: ToolCall[];
}

export interface LanguageModel {
	/** The model's answer, parsed from JSON and `unknown` on purpose since a small model may drift from the schema (`readAnswer` reads it); throws `AssistantUnreachableError` when it gives none. */
	complete(request: CompletionRequest): Promise<unknown>;
	/** One turn of a conversation with tools (docs/dev/02 §2.28.10); null when the model answered with no message at all, throws `AssistantUnreachableError` when it gives none. */
	converse(request: ConversationRequest): Promise<ModelTurn | null>;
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
