import { foldName, type MatchableContact } from './match';
import { isInitial, isKinWord } from './newcomers';

// People with a similar name, shown before adding from Immich so nobody is added twice; similar means a given name agrees, a shared last name only ranks higher.

/** The most people the comparison step shows: past a handful, the face is the better guide. */
export const MAX_SIMILAR = 5;

const words = (value: string | null) => (value ? foldName(value).split(' ').filter(Boolean) : []);

/** The words of an Immich name that can say who it is. */
const tellingWords = (name: string) =>
	name
		.split(/\s+/)
		.filter((word) => word !== '' && !isKinWord(word) && !isInitial(word))
		.flatMap((word) => words(word));

/** The ids of the people a face named `immichName` might be, the closest first. */
export function similarPeople(immichName: string, contacts: readonly MatchableContact[]): string[] {
	const wanted = tellingWords(immichName);
	if (wanted.length === 0) return [];
	const byName = new Intl.Collator(undefined, { sensitivity: 'base' }).compare;

	const scored = contacts.flatMap((contact) => {
		// Someone known by a shown name alone is called by its first word.
		const given = new Set(
			[...words(contact.firstName), ...words(contact.nickname)].filter((word) => !isKinWord(word))
		);
		if (contact.firstName === null) given.add(words(contact.displayName)[0] ?? '');
		if (!wanted.some((word) => given.has(word))) return [];
		const all = new Set([...given, ...words(contact.lastName), ...words(contact.displayName)]);
		return [{ contact, score: wanted.filter((word) => all.has(word)).length }];
	});

	return scored
		.sort(
			(a, b) =>
				b.score - a.score ||
				byName(a.contact.displayName, b.contact.displayName) ||
				a.contact.id.localeCompare(b.contact.id)
		)
		.slice(0, MAX_SIMILAR)
		.map(({ contact }) => contact.id);
}
