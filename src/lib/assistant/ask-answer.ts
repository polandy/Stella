import type { Lookup } from './ask-prompt';
import type { AskSource } from './ask-records';

/*
 * What *Ask* hands back (docs/dev/02 §2.28.8), and what came back from Home's `?/ask` as the
 * composer reads it: the answer, or why not in the server's words — without words when the round
 * trip itself failed. Pure.
 */

export interface AskAnswer {
	text: string;
	/** The records the answer cites, linked by Stella — never a link the model wrote. */
	sources: AskSource[];
	/** What was looked up, for the *Looked up* line. */
	lookedUp: Lookup[];
}

export type AskOutcome =
	{ kind: 'answered'; answer: AskAnswer | null } | { kind: 'failed'; message: string | null };

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null;

/** `result` is the action's answer as SvelteKit's `deserialize` reads it. */
export function askOutcomeOf(result: { type: string; data?: unknown }): AskOutcome {
	const data = isRecord(result.data) ? result.data : {};
	const answer = data.answer;
	if (result.type === 'success' && answer === null) return { kind: 'answered', answer: null };
	if (
		result.type === 'success' &&
		isRecord(answer) &&
		typeof answer.text === 'string' &&
		Array.isArray(answer.sources) &&
		Array.isArray(answer.lookedUp)
	)
		return { kind: 'answered', answer: answer as unknown as AskAnswer };
	const message = result.type === 'failure' ? data.assistantError : null;
	return { kind: 'failed', message: typeof message === 'string' ? message : null };
}

/** How each lookup is said on the *Looked up* line. */
export interface LookupWords {
	person(name: string): string;
	upcoming(days: number): string;
	search(text: string): string;
}

export function lookedUpParts(lookups: readonly Lookup[], words: LookupWords): string[] {
	return lookups.map((lookup) =>
		lookup.tool === 'upcoming'
			? words.upcoming(Number(lookup.argument))
			: words[lookup.tool](lookup.argument)
	);
}
