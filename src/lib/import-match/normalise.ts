// Nothing looser: a near-match taken for the same person would write one person's facts onto another unnoticed.

/** An email as every address book means it: no case, no surrounding space. */
export const normaliseEmail = (value: string): string => value.trim().toLowerCase();

/** `international` when the number names its country, else null; `tail` the last nine digits to compare a national number, null when shorter. */
export interface NormalisedPhone {
	international: string | null;
	tail: string | null;
}

/** How many trailing digits a national number is compared by. */
const TAIL = 9;

export function normalisePhone(value: string): NormalisedPhone {
	const trimmed = value.trim();
	const digits = trimmed.replace(/\D/g, '');
	const international = trimmed.startsWith('+')
		? `+${digits}`
		: digits.startsWith('00')
			? `+${digits.slice(2)}`
			: null;
	return { international, tail: digits.length >= TAIL ? digits.slice(-TAIL) : null };
}

/** `alike` (one without country, last nine digits agree) is enough to suggest a person, never to be sure. */
export function samePhone(a: NormalisedPhone, b: NormalisedPhone): 'same' | 'alike' | 'different' {
	if (a.international !== null && b.international !== null) {
		return a.international === b.international ? 'same' : 'different';
	}
	return a.tail !== null && a.tail === b.tail ? 'alike' : 'different';
}

/** No case, no accents, any word order: the API import's folding (docs/dev/02 §2.16.1). */
export function foldName(name: string): string {
	return name
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '')
		.toLowerCase()
		.split(/\s+/)
		.filter(Boolean)
		.sort()
		.join(' ');
}

/** A free-text value as two spellings of it share it: no case, single spaces. */
export const foldText = (value: string): string => value.trim().replace(/\s+/g, ' ').toLowerCase();
