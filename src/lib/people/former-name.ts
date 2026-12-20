// *Franziska Abab (formerly Widmer)* when found by a former name (docs/dev/02 §2.9); every place that finds people asks this.

import { foldForSearch as fold } from '../search/fold';

/** The former name when a query word is in it and not in the shown name, else null. */
export function foundByFormerName(
	person: { displayName: string; formerName?: string | null },
	query: string
): string | null {
	const former = person.formerName?.trim();
	if (!former) return null;
	const words = fold(query).split(/\s+/).filter(Boolean);
	const shown = fold(person.displayName);
	const formerFolded = fold(former);
	return words.some((word) => formerFolded.includes(word) && !shown.includes(word)) ? former : null;
}
