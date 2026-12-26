// Whom a plain sentence names, offered on Home before any @ (docs/dev/02 §2.22.1); it never guesses between namesakes.

export interface NameParts {
	id: string;
	firstName: string | null;
	lastName: string | null;
}

const MOST_OFFERED = 3;
/** A mention token or @handle is one piece, so no name is found inside it. */
const PIECE = /@\{[^}]*\}|@?[\p{L}\p{M}\p{N}]+(?:[’'-][\p{L}\p{M}\p{N}]+)*/gu;
const POSSESSIVE = /['’]s$/;

/** A lone display name reads as first word and rest. */
export function nameParts(person: NameParts & { displayName: string }): NameParts {
	const { id, firstName, lastName, displayName } = person;
	if (firstName || lastName) return { id, firstName, lastName };
	const [first = '', ...rest] = displayName.trim().split(/\s+/);
	return { id, firstName: first || null, lastName: rest.join(' ') || null };
}

/** Those whose whole last name stands at `at`; of several, the longest. */
function byLastName(
	namesakes: readonly NameParts[],
	text: string,
	at: number | undefined,
	ends: ReadonlySet<number>
): readonly NameParts[] {
	if (at === undefined) return [];
	const fits = namesakes.flatMap((person) => {
		const last = person.lastName?.normalize();
		return last && text.startsWith(last, at) && ends.has(at + last.length)
			? [{ person, length: last.length }]
			: [];
	});
	const longest = Math.max(...fits.map((f) => f.length));
	return fits.filter((f) => f.length === longest).map((f) => f.person);
}

/** Ids in the order their names first appear, at most three, without those in `taken`. */
export function namesInText(
	body: string,
	candidates: readonly NameParts[],
	taken: readonly string[]
): string[] {
	const text = body.normalize();
	const pieces = [...text.matchAll(PIECE)];
	const found = new Set<string>();
	/** Where a word may end, with and without its possessive. */
	const ends = new Set(
		pieces.flatMap((p) => [p.index + p[0].length, p.index + p[0].replace(POSSESSIVE, '').length])
	);
	for (const [i, piece] of pieces.entries()) {
		const word = piece[0].replace(POSSESSIVE, '');
		const namesakes = candidates.filter((c) => c.firstName === word);
		const next = pieces[i + 1];
		const gap = next && text.slice(piece.index + piece[0].length, next.index);
		const meant =
			namesakes.length > 1
				? byLastName(namesakes, text, gap?.trim() === '' ? next?.index : undefined, ends)
				: namesakes;
		const [person] = meant;
		if (meant.length === 1 && person && !taken.includes(person.id)) found.add(person.id);
	}
	return [...found].slice(0, MOST_OFFERED);
}
