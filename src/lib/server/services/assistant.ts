import type { AssistantSummary } from '../../assistant/settings';
import { assistantSummary, DEFAULT_ASSISTANT_TIMEOUT_SECONDS } from '../assistant/config';
import { createDemoModel } from '../assistant/demo-model';
import { createOpenAiCompatibleModel } from '../assistant/openai-compatible';
import type { Config } from '../config';
import type { AskDeps } from '../domain/assistant/ask';
import { createAskLookups, type AskLookupDeps } from '../domain/assistant/ask-lookups';
import type { SortItOutDeps } from '../domain/assistant/sort-it-out';
import {
	createPersonFactReads,
	type PersonFactReadDeps
} from '../domain/assistant/person-fact-reads';
import type { UniformDeps } from '../domain/assistant/uniform';
import { createAssistantTools } from '../domain/assistant/tools';
import type { RelatedReads } from '../domain/assistant/weigh-links';
import type { PersonStandingReads } from '../domain/contacts/remove-contact';
import type { RecordReads } from '../domain/assistant/weigh-records';
import type { StockReadDeps } from '../domain/assistant/stock-reads';
import type { StockSuggestDeps } from '../domain/assistant/suggest-for-stock';
import type { ContactDirectoryReads } from '../domain/contacts/directory';
import type { GiftDeps } from '../domain/gifts/gifts';
import type { ImportantDateRepository } from '../domain/dates/important-dates';
import type { PersonContextReads } from '../domain/contacts/person-context';
import type { OwnPersonReads } from '../domain/shared/idea-on-person';

const MS_PER_SECOND = 1000;

// The `assistant` context (docs/dev/08 §8.3): *Sort it out*, *Ask*, the form of a description, the gift stock (docs/dev/02 §2.28); null without a configured assistant, so no button appears.
export interface AssistantServices {
	sortItOutDeps: SortItOutDeps;
	askDeps: AskDeps;
	/** A description rewritten into the household's form (§2.28.17). */
	uniformDeps: UniformDeps;
	/** What from the gift stock suits whom (§2.28.18). */
	suggestDeps: StockSuggestDeps;
	/** What Settings shows of the configuration, the key masked (docs/dev/02 §2.28.7). */
	summary: AssistantSummary;
}

/** The part of the configuration the assistant context reads. */
export type AssistantWiringConfig = Pick<Config, 'assistant'>;

export interface AssistantWiring {
	config: AssistantWiringConfig;
	/** Overridable for tests; defaults to `AbortSignal.timeout`. */
	timeout?: (ms: number) => AbortSignal;
	/** The people context's lists, which the model may name people from. */
	directory: ContactDirectoryReads;
	/** The links and circles that tell people apart in *Sort it out*. */
	contextReads: PersonContextReads;
	/** Which member's own person somebody is, for a gift kept from them. */
	ownPeople: OwnPersonReads;
	/** The other contexts' reads *Ask* looks things up through, as the member. */
	reads: Omit<AskLookupDeps, 'directory' | 'dates'> & {
		/** Whose own person is a member's, which the stock reads never suggest. */
		gifts: Pick<GiftDeps, 'ownPeople'>;
		dates: AskLookupDeps['dates'] & Pick<ImportantDateRepository, 'listForContactVisibleTo'>;
		/** The person's contact fields, where the school stage is on record. */
		fields: PersonFactReadDeps['fields'];
		homeReads: PersonFactReadDeps['homeReads'];
		ties: PersonFactReadDeps['ties'];
		/** Links, circles and tags, which *Sort it out* changes. */
		related: RelatedReads;
		/** What a delete loses and a merge brings across. */
		standings: PersonStandingReads;
		/** The gift stock a sentence hands a piece out of. */
		stock: RecordReads['stock'] & StockReadDeps['stock'];
		/** The journal entries a sentence corrects or takes off. */
		moments: RecordReads['moments'];
		members: RecordReads['members'];
	};
}

/** The shared tool layer (docs/dev/02 §2.28.10): *Ask*'s lookups, and the tools over them: *Sort it out* weighs with them, the MCP endpoint reads. */
export function createAssistantToolLayer({
	directory,
	reads
}: Pick<AssistantWiring, 'directory' | 'reads'>) {
	const lookups = createAskLookups({ ...reads, directory });
	const facts = createPersonFactReads({
		contacts: reads.contacts,
		fields: reads.fields,
		homeReads: reads.homeReads,
		ties: reads.ties
	});
	const stockReads: StockReadDeps = {
		directory,
		facts,
		get stock() {
			return reads.stock;
		},
		get ownPeople() {
			return reads.gifts.ownPeople;
		},
		get gifts() {
			return reads.gifts.gifts;
		},
		get notes() {
			return reads.notes.notes;
		},
		get ties() {
			return reads.ties;
		}
	};
	const tools = createAssistantTools({
		lookups,
		facts,
		related: reads.related,
		standings: reads.standings,
		stock: stockReads,
		// Read when a record is looked for, so a wiring that never weighs needs none.
		records: {
			get gifts() {
				return reads.gifts.gifts;
			},
			get todos() {
				return reads.todos.todos;
			},
			get plans() {
				return reads.plans.plans;
			},
			get notes() {
				return reads.notes.notes;
			},
			get dates() {
				return reads.dates;
			},
			get moments() {
				return reads.moments;
			},
			get members() {
				return reads.members;
			},
			directory,
			get stock() {
				return reads.stock;
			}
		}
	});
	return { lookups, tools, stockReads };
}

/** The assistant group, or null when this instance has no model configured. */
export function createAssistantServices({
	config,
	directory,
	contextReads,
	ownPeople,
	reads,
	timeout = (ms) => AbortSignal.timeout(ms)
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
	const seconds =
		assistant.mode === 'demo' ? DEFAULT_ASSISTANT_TIMEOUT_SECONDS : assistant.timeoutSeconds;
	const deadline = () => timeout(seconds * MS_PER_SECOND);
	// One tool layer for both: *Ask* looks up through it, *Sort it out* weighs with it (docs/dev/02 §2.28.10).
	const { lookups, tools, stockReads } = createAssistantToolLayer({ directory, reads });
	return {
		sortItOutDeps: { directory, model, tools, contextReads, ownPeople, deadline },
		askDeps: { model, lookups, deadline },
		uniformDeps: { model, deadline },
		suggestDeps: { model, reads: stockReads, deadline },
		summary: assistantSummary(assistant)
	};
}
