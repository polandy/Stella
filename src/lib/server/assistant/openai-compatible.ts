import type { ReasoningEffort } from '../../assistant/settings';
import {
	AssistantTimedOutError,
	AssistantUnreachableError,
	type ChatMessage,
	type CompletionRequest,
	type ConversationRequest,
	type LanguageModel
} from '../domain/assistant/ports';
import type { ToolCall } from '../../assistant/tools';

// `LanguageModel` port over an OpenAI-compatible chat endpoint (docs/dev/04 §4.4); the answer is only parsed, never trusted, and neither prompt nor answer is logged.

export interface OpenAiCompatibleOptions {
	/** The API base, without a trailing slash (`STELLA_ASSISTANT_URL`). */
	url: string;
	model: string;
	apiKey: string | null;
	/** Each left out of the request when null, for a model that refuses it. */
	temperature: number | null;
	reasoningEffort: ReasoningEffort | null;
	/** Overridable for tests; defaults to the platform's `fetch`. */
	fetch?: typeof globalThis.fetch;
	/** How long one request may take (`STELLA_ASSISTANT_TIMEOUT`). */
	timeoutMs: number;
	/** Overridable for tests; defaults to `AbortSignal.timeout`. */
	timeout?: (ms: number) => AbortSignal;
	/** Where a refusal is told to the operator; defaults to `console.warn`. */
	log?: (message: string) => void;
}

interface WireToolCall {
	id?: unknown;
	function?: { name?: unknown; arguments?: unknown };
}

interface ChatAnswer {
	choices?: { message?: { content?: unknown; tool_calls?: WireToolCall[] } }[];
}

const parsed = (content: string): unknown => {
	try {
		return JSON.parse(content);
	} catch {
		// Not JSON: handed back as is, so the domain refuses it as no answer.
		return content;
	}
};

/** A call as the domain reads it; arguments arrive as a JSON string, from some servers as an object; one without a name is kept nameless, so the domain counts it as left out instead of it vanishing. */
function callOf(raw: WireToolCall, index: number): ToolCall {
	const name = raw.function?.name;
	const args = raw.function?.arguments;
	return {
		id: typeof raw.id === 'string' && raw.id ? raw.id : `call_${index}`,
		name: typeof name === 'string' ? name : '',
		arguments: typeof args === 'string' ? parsed(args) : (args ?? null)
	};
}

/** A message as the chat API takes it. */
function wireOf(message: ChatMessage) {
	switch (message.role) {
		case 'assistant':
			return {
				role: 'assistant',
				content: message.content,
				tool_calls: message.toolCalls.map((call) => ({
					id: call.id,
					type: 'function',
					function: { name: call.name, arguments: JSON.stringify(call.arguments) }
				}))
			};
		case 'tool':
			return { role: 'tool', tool_call_id: message.toolCallId, content: message.content };
		default:
			return message;
	}
}

export function createOpenAiCompatibleModel(options: OpenAiCompatibleOptions): LanguageModel {
	const fetch = options.fetch ?? globalThis.fetch;
	const timeout = options.timeout ?? ((ms: number) => AbortSignal.timeout(ms));
	const log = options.log ?? ((message: string) => console.warn(message));

	/** The first choice's message of one chat request, or null when the answer has none. */
	async function chat(body: Record<string, unknown>) {
		const headers: Record<string, string> = { 'content-type': 'application/json' };
		if (options.apiKey) headers.authorization = `Bearer ${options.apiKey}`;
		let response: Response;
		try {
			response = await fetch(`${options.url}/chat/completions`, {
				method: 'POST',
				headers,
				signal: timeout(options.timeoutMs),
				body: JSON.stringify({
					model: options.model,
					...body,
					// 0 by default: the same moment should sort the same way twice.
					...(options.temperature === null ? {} : { temperature: options.temperature }),
					// `none` by default: thinking models otherwise reason past the timeout for a task that needs none.
					...(options.reasoningEffort === null
						? {}
						: { reasoning_effort: options.reasoningEffort }),
					stream: false
				})
			});
		} catch (error) {
			if (error instanceof DOMException && error.name === 'TimeoutError')
				throw new AssistantTimedOutError();
			throw new AssistantUnreachableError(error instanceof Error ? error.message : String(error));
		}
		// The body may echo the household's words, so only the status goes into the reason; a hosted model's 400 usually names a setting the operator then sets to `default`.
		if (!response.ok) {
			log(`Assistant: ${options.model} at ${options.url} answered HTTP ${response.status}.`);
			throw new AssistantUnreachableError(`HTTP ${response.status}`);
		}
		const answer = (await response.json().catch(() => null)) as ChatAnswer | null;
		return answer?.choices?.[0]?.message ?? null;
	}

	return {
		async complete({ system, user, schema }: CompletionRequest) {
			const message = await chat({
				messages: [
					{ role: 'system', content: system },
					{ role: 'user', content: user }
				],
				response_format: {
					type: 'json_schema',
					json_schema: { name: 'answer', schema, strict: true }
				}
			});
			const content = message?.content;
			return typeof content === 'string' ? parsed(content) : undefined;
		},

		async converse({ messages, tools }: ConversationRequest) {
			const message = await chat({
				messages: messages.map(wireOf),
				tools: tools.map((tool) => ({ type: 'function', function: tool })),
				tool_choice: 'auto'
			});
			if (!message) return null;
			const calls = Array.isArray(message.tool_calls) ? message.tool_calls : [];
			return {
				content: typeof message.content === 'string' ? message.content : null,
				toolCalls: calls.map(callOf)
			};
		}
	};
}
