/*
 * The assistant's configuration as a browser may see it (docs/dev/02 §2.28.7): what Settings
 * shows, with the key masked. The server reads the environment into it
 * (`server/assistant/config.ts`); this module is pure and client-safe.
 */

/** The OpenAI `reasoning_effort` values; which a model takes is the provider's business. */
export const REASONING_EFFORTS = [
	'none',
	'minimal',
	'low',
	'medium',
	'high',
	'xhigh',
	'max'
] as const;
export type ReasoningEffort = (typeof REASONING_EFFORTS)[number];

/** What Settings shows of the assistant (docs/dev/02 §2.28.7): everything but the key in full. */
export type AssistantSummary =
	| { mode: 'demo' }
	| {
			mode: 'http';
			/** The address without a user or password in it. */
			url: string;
			model: string;
			/** Masked by `maskedKey`; null when none is set. */
			key: string | null;
			temperature: number | null;
			reasoningEffort: ReasoningEffort | null;
	  };

const MASK = '••••';

/**
 * Enough of the key to tell which one it is: up to four characters at each end, never more than
 * an eighth of it each, so a short key shows nothing.
 */
export function maskedKey(key: string): string {
	const shown = Math.min(4, Math.floor(key.length / 8));
	return shown === 0 ? MASK : `${key.slice(0, shown)}${MASK}${key.slice(-shown)}`;
}
