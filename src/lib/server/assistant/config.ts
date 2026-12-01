/*
 * The assistant's settings (docs/dev/02 §2.28, docs/dev/07): pure, so the rules across the
 * variables are tested without an environment. `config.ts` hands the raw variables over; this
 * decides. Without `STELLA_ASSISTANT_URL` the assistant appears nowhere.
 */

/** The model the docs name; any other the runtime serves works the same. */
export const DEFAULT_ASSISTANT_MODEL = 'qwen3:14b';

/** How Stella reaches the household's language model, once configured. */
export type AssistantConfig =
	| {
			mode: 'http';
			/** The OpenAI-compatible base, e.g. `http://coolermaster:11434/v1`. */
			url: string;
			model: string;
			/** For a runtime that wants one; never logged, never sent to a browser. */
			apiKey: string | null;
	  }
	/** The scripted stand-in (`demo-model.ts`), for the demo and e2e server only. */
	| { mode: 'demo' };

export interface RawAssistantSettings {
	STELLA_ASSISTANT_URL: string;
	STELLA_ASSISTANT_MODEL: string;
	STELLA_ASSISTANT_API_KEY: string;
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

/** The assistant's settings, null when it is off. Throws on a half-made configuration. */
export function readAssistantConfig(raw: RawAssistantSettings): AssistantConfig | null {
	const url = raw.STELLA_ASSISTANT_URL.trim();
	const model = raw.STELLA_ASSISTANT_MODEL.trim();
	const apiKey = raw.STELLA_ASSISTANT_API_KEY.trim();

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
		if (model || apiKey) {
			throw new Error(
				'Configuration error: STELLA_ASSISTANT_MODEL and STELLA_ASSISTANT_API_KEY need STELLA_ASSISTANT_URL.'
			);
		}
		return null;
	}
	return {
		mode: 'http',
		url: webAddress(url),
		model: model || DEFAULT_ASSISTANT_MODEL,
		apiKey: apiKey || null
	};
}
