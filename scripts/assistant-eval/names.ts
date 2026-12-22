import { foldName } from '../../src/lib/immich/match';
import { isCalled } from '../../src/lib/assistant/people';
import type { EvalLink, EvalPerson } from './household';

// Prototype of the name rules in docs/dev/concepts/assistant-actions.md §4: Stella matches the name as written, a small slip included, and never guesses between two.

/** Settled; settled past a typing slip, which the preview shows; or open among those it could be. */
export type Match =
	{ status: 'known'; id: string; corrected: boolean } | { status: 'open'; candidateIds: string[] };

/** Edits between two words, a swap of neighbours counting as one. */
export function slips(a: string, b: string): number {
	const rows = Array.from({ length: a.length + 1 }, (_, i) => [
		i,
		...Array<number>(b.length).fill(0)
	]);
	for (let j = 0; j <= b.length; j++) rows[0]![j] = j;
	for (let i = 1; i <= a.length; i++)
		for (let j = 1; j <= b.length; j++) {
			const cost = a[i - 1] === b[j - 1] ? 0 : 1;
			let best = Math.min(rows[i - 1]![j]! + 1, rows[i]![j - 1]! + 1, rows[i - 1]![j - 1]! + cost);
			if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
				best = Math.min(best, rows[i - 2]![j - 2]! + 1);
			rows[i]![j] = best;
		}
	return rows[a.length]![b.length]!;
}

/** Letters that sound alike written one way, so *Sofie* and *Sophie* are no slip at all. */
const sounded = (folded: string) =>
	folded
		.replace(/ph/g, 'f')
		.replace(/th/g, 't')
		.replace(/ck/g, 'k')
		.replace(/y/g, 'i')
		.replace(/(\p{L})\1/gu, '$1');

/** How many slips a word of this length may hold and still be meant. */
const allowed = (length: number) => (length <= 3 ? 0 : length <= 5 ? 1 : 2);
const near = (said: string, name: string) => {
	const count = slips(sounded(said), sounded(name));
	return count <= allowed(Math.min(said.length, name.length)) ? count : null;
};

const wordsOf = (person: EvalPerson) =>
	[person.firstName, person.lastName, person.nickname, person.formerName]
		.filter((name): name is string => !!name)
		.map(foldName);

/** The slips it takes to read `said` as this person: every word must be near one of their names. */
function distance(said: string, person: EvalPerson): number | null {
	const names = wordsOf(person);
	let total = 0;
	for (const word of said.split(' ')) {
		const counts = names.map((name) => near(word, name)).filter((n): n is number => n !== null);
		if (counts.length === 0) return null;
		total += Math.min(...counts);
	}
	return total;
}

/** *Annas*, *Hans's*: the name with a genitive ending taken off. */
const bare = (said: string) =>
	said
		.replace(/^@/, '')
		.replace(/['’]s?$/u, '')
		.trim();

export function matchName(
	people: readonly EvalPerson[],
	raw: string,
	linkedTo?: { id: string; links: readonly EvalLink[] }
): Match {
	const said = bare(raw);
	const folded = foldName(said);
	if (!folded) return { status: 'open', candidateIds: [] };
	const genitive = folded.endsWith('s') ? said.replace(/s$/, '') : said;
	let fits = people.filter((person) => isCalled(person, said));
	if (fits.length === 0) fits = people.filter((person) => isCalled(person, genitive));
	if (fits.length === 1) return { status: 'known', id: fits[0]!.id, corrected: false };
	if (fits.length > 1) {
		// *Noah und Mia*: the one already linked to the other person named is meant.
		const tied = linkedTo
			? fits.filter((person) =>
					linkedTo.links.some(
						({ a, b }) =>
							(a === person.id && b === linkedTo.id) || (b === person.id && a === linkedTo.id)
					)
				)
			: [];
		return tied.length === 1
			? { status: 'known', id: tied[0]!.id, corrected: false }
			: { status: 'open', candidateIds: fits.map((person) => person.id) };
	}
	const nearOnes = people
		.map((person) => ({ id: person.id, slips: distance(folded, person) }))
		.filter((row): row is { id: string; slips: number } => row.slips !== null)
		.sort((a, b) => a.slips - b.slips);
	const best = nearOnes.filter((row) => row.slips === nearOnes[0]?.slips);
	// A whole name with a slip is sure enough to settle and show; a first name alone stays a choice.
	return best.length === 1 && folded.includes(' ')
		? { status: 'known', id: best[0]!.id, corrected: true }
		: { status: 'open', candidateIds: nearOnes.slice(0, 5).map((row) => row.id) };
}
