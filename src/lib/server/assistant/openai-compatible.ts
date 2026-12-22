import type { ReasoningEffort } from '../../assistant/settings';
import {
	abortFailure,
	AssistantTimedOutError,
	AssistantUnreachableError,
	type CompletionRequest,
	type LanguageModel
} from '../domain/assistant/ports';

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
	/** Where a refusal is told to the operator; defaults to `console.warn`. */
	log?: (message: string) => void;
}

interface ChatAnswer {
	choices?: { message?: { content?: unknown } }[];
}

const parsed = (content: string): unknown => {
	try {
		return JSON.parse(content);
	} catch {
		// Not JSON: handed back as is, so the domain refuses it as no answer.
		return content;
	}
};

export function createOpenAiCompatibleModel(options: OpenAiCompatibleOptions): LanguageModel {
	const fetch = options.fetch ?? globalThis.fetch;
	const log = options.log ?? ((message: string) => console.warn(message));

	/** The first choice's message of one chat request, or null when the answer has none. */
	async function chat(body: Record<string, unknown>, signal: AbortSignal) {
		const headers: Record<string, string> = { 'content-type': 'application/json' };
		if (options.apiKey) headers.authorization = `Bearer ${options.apiKey}`;
		let response: Response;
		try {
			response = await fetch(`${options.url}/chat/completions`, {
				method: 'POST',
				headers,
				signal,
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
			if (signal.aborted) throw abortFailure(signal);
			if (error instanceof DOMException && error.name === 'TimeoutError')
				throw new AssistantTimedOutError();
			throw new AssistantUnreachableError(error instanceof Error ? error.message : String(error));
		}
		// The body may echo the household's words, so only the status goes into the reason; a hosted model's 400 usually names a setting the operator then sets to `default`.
		if (!response.ok) {
			log(`Assistant: ${options.model} at ${options.url} answered HTTP ${response.status}.`);
			throw new AssistantUnreachableError(`HTTP ${response.status}`);
		}
		const answer = (await response.json().catch(() => {
			if (signal.aborted) throw abortFailure(signal);
			return null;
		})) as ChatAnswer | null;
		return answer?.choices?.[0]?.message ?? null;
	}

	return {
		async complete({ system, user, schema, signal }: CompletionRequest) {
			const body = {
				messages: [
					{ role: 'system', content: system },
					{ role: 'user', content: user }
				],
				response_format: {
					type: 'json_schema',
					json_schema: { name: 'answer', schema, strict: true }
				}
			};
			const message = await chat(body, signal);
			const content = message?.content;
			return typeof content === 'string' ? parsed(content) : undefined;
		}
	};
}
