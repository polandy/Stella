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

/** Ids in the order their names first appear, at most three, without those in `taken`. */
export function namesInText(
	body: string,
	candidates: readonly NameParts[],
	taken: readonly string[]
): string[] {
	const text = body.normalize();
	const pieces = [...text.matchAll(PIECE)];
	const found = new Set<string>();
	for (const [i, piece] of pieces.entries()) {
		const word = piece[0].replace(POSSESSIVE, '');
		const namesakes = candidates.filter((c) => c.firstName === word);
		let meant = namesakes;
		if (namesakes.length > 1) {
			const next = pieces[i + 1];
			const gap = next && text.slice(piece.index + piece[0].length, next.index);
			const lastName = gap?.trim() === '' ? next?.[0].replace(POSSESSIVE, '') : undefined;
			meant = namesakes.filter((c) => c.lastName === lastName);
		}
		const [person] = meant;
		if (meant.length === 1 && person && !taken.includes(person.id)) found.add(person.id);
	}
	return [...found].slice(0, MOST_OFFERED);
}
