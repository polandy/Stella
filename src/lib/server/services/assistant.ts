import type { AssistantSummary } from '../../assistant/settings';
import { assistantSummary } from '../assistant/config';
import { createDemoModel } from '../assistant/demo-model';
import { createOpenAiCompatibleModel } from '../assistant/openai-compatible';
import type { Config } from '../config';
import type { SortItOutDeps } from '../domain/assistant/sort-it-out';
import type { ContactDirectoryReads } from '../domain/contacts/directory';

/*
 * The `assistant` bounded context of the composition root (docs/dev/08 §8.3): *Sort it out* in
 * the composer (docs/dev/02 §2.28). Built once per process by `createServices`; the edge reads it
 * off `locals.services.assistant`, which is null when this instance has no assistant — the
 * button then appears nowhere.
 */
export interface AssistantServices {
	sortItOutDeps: SortItOutDeps;
	/** What Settings shows of the configuration, the key masked (docs/dev/02 §2.28.7). */
	summary: AssistantSummary;
}

/** The part of the configuration the assistant context reads. */
export type AssistantWiringConfig = Pick<Config, 'assistant'>;

export interface AssistantWiring {
	config: AssistantWiringConfig;
	/** The people context's lists, which the model may name people from. */
	directory: ContactDirectoryReads;
}

/** The assistant group, or null when this instance has no model configured. */
export function createAssistantServices({
	config,
	directory
}: AssistantWiring): AssistantServices | null {
	const { assistant } = config;
	if (!assistant) return null;
	// The demo server gets the scripted stand-in, so *Sort it out* can be tried without a GPU.
	const model =
		assistant.mode === 'demo'
			? createDemoModel()
			: createOpenAiCompatibleModel({
					url: assistant.url,
					model: assistant.model,
					apiKey: assistant.apiKey,
					temperature: assistant.temperature,
					reasoningEffort: assistant.reasoningEffort
				});
	return { sortItOutDeps: { directory, model }, summary: assistantSummary(assistant) };
}
