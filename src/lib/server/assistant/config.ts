import {
	maskedKey,
	REASONING_EFFORTS,
	type AssistantSummary,
	type ReasoningEffort
} from '../../assistant/settings';

/*
 * The assistant's settings (docs/dev/02 §2.28, docs/dev/07): pure, so the rules across the
 * variables are tested without an environment. `config.ts` hands the raw variables over; this
 * decides. Without `STELLA_ASSISTANT_URL` the assistant appears nowhere.
 */

/** The model the docs name; any other the runtime serves works the same. */
export const DEFAULT_ASSISTANT_MODEL = 'gemma4:26b-a4b';

/** Written instead of a value: send nothing, the provider's own default holds. */
const PROVIDER_DEFAULT = 'default';

/** How Stella reaches the household's language model, once configured. */
export type AssistantConfig =
	| {
			mode: 'http';
			/** The OpenAI-compatible base, e.g. `http://coolermaster:11434/v1`. */
			url: string;
			model: string;
			/** For a runtime that wants one; never logged, never sent to a browser whole. */
			apiKey: string | null;
			/** Null: not sent. A hosted model may refuse one it does not take (docs/dev/07). */
			temperature: number | null;
			reasoningEffort: ReasoningEffort | null;
	  }
	/** The scripted stand-in (`demo-model.ts`), for the demo and e2e server only. */
	| { mode: 'demo' };

export interface RawAssistantSettings {
	STELLA_ASSISTANT_URL: string;
	STELLA_ASSISTANT_MODEL: string;
	STELLA_ASSISTANT_API_KEY: string;
	STELLA_ASSISTANT_TEMPERATURE: string;
	STELLA_ASSISTANT_REASONING_EFFORT: string;
	STELLA_ASSISTANT_DEMO: boolean;
	SEED_DEMO: boolean;
}

/** The address with the trailing slash dropped; throws naming the variable, never its value. */
function webAddress(raw: string): string {
	let protocol = '';
	try {
		protocol = new URL(raw).protocol;
	} catch {
		// Reported below, with the same message as a wrong scheme.
	}
	if (protocol !== 'http:' && protocol !== 'https:') {
		throw new Error(
			'Configuration error: STELLA_ASSISTANT_URL must be an http:// or https:// address.'
		);
	}
	return raw.replace(/\/+$/, '');
}

/** Unset: 0, the same moment sorts the same way twice; `default`: not sent. */
function temperatureOf(raw: string): number | null {
	if (raw === '') return 0;
	if (raw === PROVIDER_DEFAULT) return null;
	const value = Number(raw);
	if (!/^\d+(\.\d+)?$/.test(raw) || value > 2) {
		throw new Error(
			'Configuration error: STELLA_ASSISTANT_TEMPERATURE must be a number from 0 to 2, or default.'
		);
	}
	return value;
}

/** Unset: `none`, a thinking model answers at once; `default`: not sent. */
function reasoningEffortOf(raw: string): ReasoningEffort | null {
	if (raw === '') return 'none';
	if (raw === PROVIDER_DEFAULT) return null;
	const effort = REASONING_EFFORTS.find((known) => known === raw);
	if (!effort) {
		throw new Error(
			`Configuration error: STELLA_ASSISTANT_REASONING_EFFORT must be one of ${REASONING_EFFORTS.join(', ')}, or default.`
		);
	}
	return effort;
}

/** The assistant's settings, null when it is off. Throws on a half-made configuration. */
export function readAssistantConfig(raw: RawAssistantSettings): AssistantConfig | null {
	const url = raw.STELLA_ASSISTANT_URL.trim();
	const model = raw.STELLA_ASSISTANT_MODEL.trim();
	const apiKey = raw.STELLA_ASSISTANT_API_KEY.trim();
	const temperature = raw.STELLA_ASSISTANT_TEMPERATURE.trim();
	const reasoningEffort = raw.STELLA_ASSISTANT_REASONING_EFFORT.trim();

	if (raw.STELLA_ASSISTANT_DEMO) {
		if (!raw.SEED_DEMO) {
			throw new Error(
				'Configuration error: STELLA_ASSISTANT_DEMO=true is for the demo household and needs SEED_DEMO=true.'
			);
		}
		if (url) {
			throw new Error(
				'Configuration error: STELLA_ASSISTANT_DEMO=true cannot be combined with STELLA_ASSISTANT_URL.'
			);
		}
		return { mode: 'demo' };
	}

	if (!url) {
		if (model || apiKey || temperature || reasoningEffort) {
			throw new Error(
				'Configuration error: the STELLA_ASSISTANT_* settings need STELLA_ASSISTANT_URL.'
			);
		}
		return null;
	}
	return {
		mode: 'http',
		url: webAddress(url),
		model: model || DEFAULT_ASSISTANT_MODEL,
		apiKey: apiKey || null,
		temperature: temperatureOf(temperature),
		reasoningEffort: reasoningEffortOf(reasoningEffort)
	};
}

export function assistantSummary(config: AssistantConfig): AssistantSummary {
	if (config.mode === 'demo') return config;
	const url = new URL(config.url);
	url.username = '';
	url.password = '';
	return {
		mode: 'http',
		url: url.href.replace(/\/+$/, ''),
		model: config.model,
		key: config.apiKey === null ? null : maskedKey(config.apiKey),
		temperature: config.temperature,
		reasoningEffort: config.reasoningEffort
	};
}
