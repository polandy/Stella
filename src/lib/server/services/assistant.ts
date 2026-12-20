import type { AssistantSummary } from '../../assistant/settings';
import { assistantSummary } from '../assistant/config';
import { createDemoModel } from '../assistant/demo-model';
import { createOpenAiCompatibleModel } from '../assistant/openai-compatible';
import type { Config } from '../config';
import type { AskDeps } from '../domain/assistant/ask';
import { createAskLookups, type AskLookupDeps } from '../domain/assistant/ask-lookups';
import type { SortItOutDeps } from '../domain/assistant/sort-it-out';
import type { ContactDirectoryReads } from '../domain/contacts/directory';

const MS_PER_SECOND = 1000;

// The `assistant` context (docs/dev/08 §8.3): *Sort it out* and *Ask* (docs/dev/02 §2.28); null when this instance has no assistant, so the button appears nowhere.
export interface AssistantServices {
	sortItOutDeps: SortItOutDeps;
	askDeps: AskDeps;
	/** What Settings shows of the configuration, the key masked (docs/dev/02 §2.28.7). */
	summary: AssistantSummary;
}

/** The part of the configuration the assistant context reads. */
export type AssistantWiringConfig = Pick<Config, 'assistant'>;

export interface AssistantWiring {
	config: AssistantWiringConfig;
	/** The people context's lists, which the model may name people from. */
	directory: ContactDirectoryReads;
	/** The other contexts' reads *Ask* looks things up through, as the member. */
	reads: Omit<AskLookupDeps, 'directory'>;
}

/** The assistant group, or null when this instance has no model configured. */
export function createAssistantServices({
	config,
	directory,
	reads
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
					reasoningEffort: assistant.reasoningEffort,
					timeoutMs: assistant.timeoutSeconds * MS_PER_SECOND
				});
	return {
		sortItOutDeps: { directory, model },
		askDeps: { model, lookups: createAskLookups({ ...reads, directory }) },
		summary: assistantSummary(assistant)
	};
}
