import type { ReasoningEffort } from '../../assistant/settings';
import {
	AssistantUnreachableError,
	type CompletionRequest,
	type LanguageModel
} from '../domain/assistant/ports';

/*
 * The `LanguageModel` port over an OpenAI-compatible chat endpoint — Ollama's `/v1`, llama.cpp's
 * server, LM Studio, or a hosted one such as OpenRouter or OpenAI (docs/dev/04 §4.4). One `fetch`, no SDK. The answer is asked for as structured
 * output against the prompt's schema; what comes back is still only parsed, never trusted.
 * Neither the prompt nor the answer is logged: both are the household's words.
 */

/** Long enough for a first request that loads the model into the GPU (§2.28.4). */
const TIMEOUT_MS = 30_000;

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
	/** Overridable for tests; defaults to a 30-second timeout. */
	timeout?: () => AbortSignal;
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
	const timeout = options.timeout ?? (() => AbortSignal.timeout(TIMEOUT_MS));
	const log = options.log ?? ((message: string) => console.warn(message));
	return {
		async complete({ system, user, schema }: CompletionRequest) {
			const headers: Record<string, string> = { 'content-type': 'application/json' };
			if (options.apiKey) headers.authorization = `Bearer ${options.apiKey}`;
			let response: Response;
			try {
				response = await fetch(`${options.url}/chat/completions`, {
					method: 'POST',
					headers,
					signal: timeout(),
					body: JSON.stringify({
						model: options.model,
						messages: [
							{ role: 'system', content: system },
							{ role: 'user', content: user }
						],
						response_format: {
							type: 'json_schema',
							json_schema: { name: 'answer', schema, strict: true }
						},
						// 0 by default: the same moment should sort the same way twice.
						...(options.temperature === null ? {} : { temperature: options.temperature }),
						// `none` by default: thinking models (qwen3, gemma4) otherwise reason ten times longer
						// than they answer, past the timeout, for a task that needs none.
						...(options.reasoningEffort === null
							? {}
							: { reasoning_effort: options.reasoningEffort }),
						stream: false
					})
				});
			} catch (error) {
				const late = error instanceof DOMException && error.name === 'TimeoutError';
				throw new AssistantUnreachableError(
					late ? 'timed out' : error instanceof Error ? error.message : String(error)
				);
			}
			// The body may echo the household's words; only the status goes into the reason. A hosted
			// model's 400 usually names a setting it refuses, which the operator then sets to `default`.
			if (!response.ok) {
				log(`Assistant: ${options.model} at ${options.url} answered HTTP ${response.status}.`);
				throw new AssistantUnreachableError(`HTTP ${response.status}`);
			}
			const answer = (await response.json().catch(() => null)) as ChatAnswer | null;
			const content = answer?.choices?.[0]?.message?.content;
			return typeof content === 'string' ? parsed(content) : undefined;
		}
	};
}
