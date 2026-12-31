import { foldForSearch as fold } from '../search/fold';

/** Every name a person goes by; a former name counts, after the ones in use. */
export interface NamedPerson {
	displayName: string;
	firstName?: string | null;
	lastName?: string | null;
	nickname?: string | null;
	formerName?: string | null;
}

/** How well a query fits the names, best first; `none` is a match by anything else on record. */
const RANK = { whole: 0, start: 1, wordStart: 2, inside: 3, none: 4 } as const;

const isNamed = (name: string | null | undefined): name is string => !!name?.trim();
/** Split as the search index splits, so punctuation typed or in a name never hides a match. */
const wordsOf = (folded: string): string[] => folded.match(/[\p{L}\p{N}]+/gu) ?? [];

/** How well the folded, trimmed query `q` fits the person's names (docs/dev/02 §2.9). */
function rank(person: NamedPerson, q: string): number {
	const inUse = [person.displayName, person.firstName, person.lastName, person.nickname]
		.filter(isNamed)
		.map((name) => fold(name.trim()));
	if (inUse.includes(q)) return RANK.whole;
	if (inUse.some((name) => name.startsWith(q))) return RANK.start;

	const names = isNamed(person.formerName) ? [...inUse, fold(person.formerName)] : inUse;
	const typed = wordsOf(q);
	// Punctuation alone has no words; it is looked up as typed.
	if (typed.length === 0) return names.some((n) => n.includes(q)) ? RANK.inside : RANK.none;
	const nameWords = names.flatMap(wordsOf);
	if (typed.every((word) => nameWords.some((n) => n.startsWith(word)))) return RANK.wordStart;
	if (typed.every((word) => nameWords.some((n) => n.includes(word)))) return RANK.inside;
	return RANK.none;
}

/** Whether the names alone explain the match: every word typed is in one of them. */
export function matchedByName(person: NamedPerson, query: string): boolean {
	const q = fold(query.trim());
	return q !== '' && rank(person, q) !== RANK.none;
}

/** The people found, best name match first; equals keep their order, an empty query changes nothing. */
export function nameFirst<T extends NamedPerson>(people: readonly T[], query: string): T[] {
	const q = fold(query.trim());
	if (q === '') return [...people];
	return people
		.map((person) => ({ person, rank: rank(person, q) }))
		.sort((a, b) => a.rank - b.rank)
		.map(({ person }) => person);
}

/** The people found, parted into those a name explains and the others, each in the order they came; an empty query leaves no others. */
export function splitByName<T extends NamedPerson>(
	people: readonly T[],
	query: string
): { named: T[]; others: T[] } {
	if (query.trim() === '') return { named: [...people], others: [] };
	const named: T[] = [];
	const others: T[] = [];
	for (const person of people) (matchedByName(person, query) ? named : others).push(person);
	return { named, others };
}
