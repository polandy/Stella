import type { ActionWord, RawChange } from '../../assistant/reading';

// The scripted model's cues for a sentence about a whole person (docs/dev/02 §2.28.15).

/** *Lea ist dieselbe Person wie Ben*. */
export const SAME_PERSON = /\b(?:ist dieselbe Person wie|is the same person as)\s+(.+)/i;

/** *Archiviere Hans Brunner*, *Lösch Felix Berger*: the whole person, by first or full name. */
const PERSON_AWAY =
	/^(Archiviere|Archive|Lösch|Lösche|Delete)\s+(\p{Lu}\p{L}*(?:\s\p{Lu}\p{L}*)?)$/u;
/** *Felix Berger bitte ganz löschen*, *Please delete Felix Berger altogether*. */
const PERSON_GONE =
	/^(?:(\p{Lu}\p{L}*(?:\s\p{Lu}\p{L}*)?) bitte ganz löschen|Please delete (\p{Lu}\p{L}*(?:\s\p{Lu}\p{L}*)?) altogether)$/u;
/** A change the assistant cannot make yet: *Lea hat mir einen Kaktus geschenkt*. */
const GAVE_ME =
	/^(\p{Lu}\p{L}*(?:\s\p{Lu}\p{L}*)?)\s+(?:hat mir|gave me)\s+(?:einen|eine|ein|a|an)\s+(.+?)(?:\s+geschenkt)?$/u;

/** The change such a sentence asks for; null for any other. */
export function wholePersonOf(
	sentence: string
): { action: ActionWord; fields: Partial<RawChange> } | null {
	const away = PERSON_AWAY.exec(sentence);
	if (away) {
		const action = /^archiv/i.test(away[1] ?? '') ? 'person_archive' : 'person_delete';
		return { action, fields: { person: away[2] ?? null } };
	}
	const gone = PERSON_GONE.exec(sentence);
	if (gone) return { action: 'person_delete', fields: { person: gone[1] ?? gone[2] ?? null } };
	const [, giver, thing] = GAVE_ME.exec(sentence) ?? [];
	return giver && thing
		? { action: 'gift_given', fields: { person: 'me', other: giver, text: thing } }
		: null;
}

/** *Lea ist die Schwester von Ben*. */
export const SISTER = /\b(?:ist die Schwester von|is the sister of)\s+(.+)/i;
/** *Elias ist nicht der Onkel, sondern der Götti von Theo*. */
export const GODFATHER =
	/\b(?:ist nicht der Onkel, sondern der (?:Götti|Pate) von|is not the uncle but the godfather of)\s+(.+)/i;
/** *Lea hat sich gestern von Ben getrennt*. */
export const SPLIT_UP = /\bhat sich (?:(\p{L}+) )?von\s+(.+?)\s+getrennt$/iu;
/** *Elias ist nicht der Onkel von Theo*. */
export const NOT_UNCLE = /\b(?:ist nicht der Onkel von|is not the uncle of)\s+(.+)/i;
