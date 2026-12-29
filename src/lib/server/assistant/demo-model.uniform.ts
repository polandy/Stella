/** A description holding this gets an answer the check refuses, to show that failure. */
const DEMO_NONSENSE_CUE = '[demo: nonsense]';

/** The stand-in's rewrite of a description (docs/dev/02 §2.28.17): its first sentence, ending in a full stop. */
export function uniformOf(text: string): { description: string } {
	if (text.includes(DEMO_NONSENSE_CUE)) return { description: 'ab 99 Jahren' };
	const first = /^[\s\S]*?[.!?](?= )/.exec(text)?.[0] ?? text;
	return { description: first.replace(/[.!?]?$/, '.') };
}
