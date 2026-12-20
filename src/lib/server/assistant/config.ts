import {
	maskedKey,
	REASONING_EFFORTS,
	type AssistantSummary,
	type ReasoningEffort
} from '../../assistant/settings';

// The assistant's settings (docs/dev/02 §2.28, docs/dev/07), pure so the rules are tested without an environment; without `STELLA_ASSISTANT_URL` the assistant appears nowhere.

/** The model the docs name; any other the runtime serves works the same. */
export const DEFAULT_ASSISTANT_MODEL = 'gemma4:26b-a4b';

/** How long one request may take: a local model on a modest GPU needs about a minute for a long moment (docs/dev/02 §2.28.4). */
export const DEFAULT_ASSISTANT_TIMEOUT_SECONDS = 60;

/** Beyond ten minutes nobody is still waiting at the composer. */
export const MAX_ASSISTANT_TIMEOUT_SECONDS = 600;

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
			/** How long one request may take before the member is told it is not reachable. */
			timeoutSeconds: number;
	  }
	/** The scripted stand-in (`demo-model.ts`), for the demo and e2e server only. */
	| { mode: 'demo' };

export interface RawAssistantSettings {
	STELLA_ASSISTANT_URL: string;
	STELLA_ASSISTANT_MODEL: string;
	STELLA_ASSISTANT_API_KEY: string;
	STELLA_ASSISTANT_TEMPERATURE: string;
	STELLA_ASSISTANT_REASONING_EFFORT: string;
	STELLA_ASSISTANT_TIMEOUT: string;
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

/** Unset: the default; otherwise whole seconds from 1 to the maximum. */
function timeoutSecondsOf(raw: string): number {
	if (raw === '') return DEFAULT_ASSISTANT_TIMEOUT_SECONDS;
	const value = Number(raw);
	if (!/^\d+$/.test(raw) || value < 1 || value > MAX_ASSISTANT_TIMEOUT_SECONDS) {
		throw new Error(
			`Configuration error: STELLA_ASSISTANT_TIMEOUT must be whole seconds from 1 to ${MAX_ASSISTANT_TIMEOUT_SECONDS}.`
		);
	}
	return value;
}

/** The assistant's settings, null when it is off. Throws on a half-made configuration. */
export function readAssistantConfig(raw: RawAssistantSettings): AssistantConfig | null {
	const url = raw.STELLA_ASSISTANT_URL.trim();
	const model = raw.STELLA_ASSISTANT_MODEL.trim();
	const apiKey = raw.STELLA_ASSISTANT_API_KEY.trim();
	const temperature = raw.STELLA_ASSISTANT_TEMPERATURE.trim();
	const reasoningEffort = raw.STELLA_ASSISTANT_REASONING_EFFORT.trim();
	const timeout = raw.STELLA_ASSISTANT_TIMEOUT.trim();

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
		if (model || apiKey || temperature || reasoningEffort || timeout) {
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
		reasoningEffort: reasoningEffortOf(reasoningEffort),
		timeoutSeconds: timeoutSecondsOf(timeout)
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
		reasoningEffort: config.reasoningEffort,
		timeoutSeconds: config.timeoutSeconds
	};
}
