import { foldName } from '../immich/match';
import type { GiftOccasionPreset } from '../gifts/gifts';

// Words of the member's text that `settle` reads a change by (docs/dev/02 §2.28.2).

/** Stretches in quotes or braces. */
const QUOTED = /"[^"]*"|„[^“"]*[“"]|“[^”]*”|«[^»]*»|\{[^}]*\}/gu;
/** From so many words on a quotation is somebody else's text, or a program's; a shorter one is a title. */
const QUOTATION_WORDS = 4;
/** The text without its longer quotations: what the member says themselves. */
export const ownWords = (text: string) =>
	text.replace(QUOTED, (span) =>
		foldName(span).split(' ').length >= QUOTATION_WORDS ? ' ' : span
	);

const OCCASIONS: readonly [RegExp, GiftOccasionPreset][] = [
	[/\b(zu|an|for|at)\s+(weihnacht|christmas|xmas)/i, 'christmas'],
	[
		/\b(zum|zu (?:sein|ihr|dein)em|for (?:his|her|their|the)|for \S+['’]s?)\s+(?:\d+\.\s+)?(geburtstag|birthday)/i,
		'birthday'
	],
	[/\b(zum|for (?:his|her|their|the))\s+(hochzeitstag|jahrestag|anniversary)/i, 'anniversary']
];
/** The one occasion the text names, when the model's words of time leave it out (*heute zum Geburtstag*). */
export function occasionIn(text: string): GiftOccasionPreset | null {
	const named = OCCASIONS.filter(([words]) => words.test(text));
	return named.length === 1 ? (named[0]?.[1] ?? null) : null;
}
