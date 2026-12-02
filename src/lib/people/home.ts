import { listSentence, type LinkedSentence } from '#lib/i18n/linked.js';
import type { RelationshipCategory } from '#lib/relationships/categories.js';
import type { RelationshipStatus } from '#lib/relationships/status.js';
import { removalKey } from '#lib/undo/keys.js';

/** One of the people someone lives with, as the page reads them. */
export interface Housemate {
	id: string;
	displayName: string;
}

/** *lives with Anna and Peter Brunner*, every name a link; the language joins and places them. */
export function livesWithSentence(
	housemates: readonly Housemate[],
	list: (names: string[]) => string,
	say: (names: string) => string
): LinkedSentence {
	return listSentence(housemates, list, say);
}

/** The key of someone moving out of a home, held while its undo window is open. */
export const movingOutKey = (homeId: string, contactId: string): string =>
	removalKey('home-member', `${homeId}/${contactId}`);

/** Homes as they read now: one being moved out of, or a leaving housemate, is gone while the undo window is open. */
export function homesShown<H extends { id: string; livesWith: readonly Housemate[] }>(
	homes: readonly H[],
	contactId: string,
	isPending: (key: string) => boolean
): H[] {
	return homes
		.filter((home) => !isPending(movingOutKey(home.id, contactId)))
		.map((home) => ({
			...home,
			livesWith: home.livesWith.filter((mate) => !isPending(movingOutKey(home.id, mate.id)))
		}));
}

/** An address of several lines as one, the way the card reads it. */
export function oneLine(value: string): string {
	return value
		.split('\n')
		.map((line) => line.trim())
		.filter(Boolean)
		.join(', ');
}

/** The categories of tie whose people most often live together: family and partners. */
const LIVES_TOGETHER: readonly RelationshipCategory[] = ['family', 'romantic'];

/** Family and partners first, never the person or anyone already living there. */
export function sharingCandidates<P extends { id: string }>(
	people: readonly P[],
	ties: readonly {
		otherContactId: string;
		category: RelationshipCategory;
		status: RelationshipStatus;
	}[],
	exclude: readonly string[]
): P[] {
	const left = new Set(exclude);
	const close = new Set(
		ties
			.filter((tie) => tie.status === 'current' && LIVES_TOGETHER.includes(tie.category))
			.map((tie) => tie.otherContactId)
	);
	const offered = people.filter((person) => !left.has(person.id));
	return [
		...offered.filter((person) => close.has(person.id)),
		...offered.filter((person) => !close.has(person.id))
	];
}
