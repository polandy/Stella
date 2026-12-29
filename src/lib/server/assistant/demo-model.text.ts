import { AssistantTimedOutError } from '../domain/assistant/ports';

/** A text holding this plays a model slower than the timeout, so the demo and e2e can show that failure. */
export const DEMO_TOO_SLOW_CUE = '[demo: too slow]';

/** The text a prompt fences off, after playing a slow model on its cue. */
export function sentTextOf(user: string): string {
	const text = /<text>\n([\s\S]*)\n<\/text>$/.exec(user)?.[1] ?? '';
	playSlowOn(text);
	return text;
}

/** Plays a model slower than the timeout when `text` holds the cue. */
export function playSlowOn(text: string): void {
	if (text.includes(DEMO_TOO_SLOW_CUE)) throw new AssistantTimedOutError();
}
