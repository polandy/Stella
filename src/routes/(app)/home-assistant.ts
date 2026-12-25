import type { AssistantSummary } from '#lib/assistant/settings.js';
import { limitSecondsOf } from '#lib/assistant/waiting.js';
import { DEFAULT_ASSISTANT_TIMEOUT_SECONDS } from '#lib/server/assistant/config.js';

/** Home's assistant: offered only where the household runs a model, with one answer's limit for the status line (docs/dev/02 §2.28.1). */
export function assistantFor(assistant: { summary: AssistantSummary } | null): {
	assistant: boolean;
	assistantSeconds: number;
} {
	return {
		assistant: assistant !== null,
		assistantSeconds: limitSecondsOf(assistant?.summary ?? null, DEFAULT_ASSISTANT_TIMEOUT_SECONDS)
	};
}
