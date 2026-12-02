import { splitTypedName } from '../people/new-person';
import { foldName, type MatchableImmichPerson } from './match';

// Named Immich faces nobody holds (even someone unseen, docs/dev/04 ADR-096) and *Find your people* proposes for nobody, so no person shows in both tabs.

export interface NewcomerInput {
	people: readonly MatchableImmichPerson[];
	/** Faces linked to anyone, whether or not the member sees them. */
	heldPersonIds: ReadonlySet<string>;
	/** Faces *Find your people* proposes for someone the member sees. */
	proposedPersonIds: ReadonlySet<string>;
	/** Faces the household said are nobody to add. */
	ignoredPersonIds: ReadonlySet<string>;
}

/** One row of the list: a face in Immich, by the name Immich gives it. */
export interface ImmichNewcomer {
	personId: string;
	name: string;
}

const tidy = (name: string) => name.trim().replace(/\s+/g, ' ');

/** In Immich's rough most-photographed order until `mostPhotosFirst` settles it; two faces of one name stay two rows. */
export function immichNewcomers(input: NewcomerInput): ImmichNewcomer[] {
	return input.people
		.filter(
			(p) =>
				!p.hidden &&
				!input.heldPersonIds.has(p.id) &&
				!input.proposedPersonIds.has(p.id) &&
				!input.ignoredPersonIds.has(p.id)
		)
		.map((p) => ({ personId: p.id, name: tidy(p.name) }))
		.filter((p) => p.name !== '');
}

/** Most photos first, uncounted faces last, ties by name then id, so the list never reshuffles. */
export function mostPhotosFirst<
	T extends { personId: string; name: string; photoCount: number | null }
>(rows: readonly T[]): T[] {
	const byName = new Intl.Collator(undefined, { sensitivity: 'base' }).compare;
	return [...rows].sort(
		(a, b) =>
			(b.photoCount ?? -1) - (a.photoCount ?? -1) ||
			byName(a.name, b.name) ||
			a.personId.localeCompare(b.personId)
	);
}

/** Kin words before a name (*Opa Manfred*) say who someone is to the family, so they become the nickname (docs/dev/02 §2.2). */
const KIN_WORDS = new Set(
	[
		// German, and the Swiss forms a family uses
		'opa',
		'oma',
		'uropa',
		'uroma',
		'grossvater',
		'grossmutter',
		'grosi',
		'grospi',
		'neni',
		'tante',
		'onkel',
		'gotti',
		'götti',
		'gotte',
		'pate',
		'patin',
		'papa',
		'mama',
		'papi',
		'mami',
		'vati',
		'mutti',
		// English
		'grandpa',
		'grandma',
		'grandad',
		'granddad',
		'granny',
		'grandfather',
		'grandmother',
		'nana',
		'aunt',
		'auntie',
		'aunty',
		'uncle',
		'dad',
		'daddy',
		'mum',
		'mom',
		'mummy',
		'mommy',
		'godmother',
		'godfather'
	].map(foldName)
);

/** Whether a word, as written in a name, is a kin word like *Opa* or *Aunt*. */
export function isKinWord(word: string): boolean {
	return KIN_WORDS.has(foldName(word));
}

/** A single letter, with or without its full stop — *B.* in *Jonas B.* — which is no last name. */
export const isInitial = (word: string) => /^\p{L}\.?$/u.test(word);

/** The name a person added from Immich starts with; the member can change any of it. */
export interface NameFromImmich {
	firstName: string;
	lastName: string;
	nickname: string;
}

/** First word is the first name, the rest the last (`van der Berg` stays one); a leading kin word becomes the nickname unless alone; a trailing initial is dropped. */
export function newPersonFromImmichName(name: string): NameFromImmich {
	let words = tidy(name).split(' ').filter(Boolean);
	let nickname = '';
	if (words.length > 1 && isKinWord(words[0])) {
		nickname = words[0];
		words = words.slice(1);
	}
	if (words.length > 1 && isInitial(words[words.length - 1])) words = words.slice(0, -1);
	const { firstName, lastName } = splitTypedName(words.join(' '));
	return { firstName, lastName, nickname };
}
