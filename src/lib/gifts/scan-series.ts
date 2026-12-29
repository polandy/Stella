// The card a code opens while scanning several in a row (docs/dev/02 §2.25.17); pure.

import { titleToSave, type CodeAnswer } from './code-form';

/** `later` keeps the code as the name: no connection, or a source out of reach. */
export type CardKind = 'looking' | 'found' | 'inStock' | 'unknown' | 'byHand' | 'later';

/** A card waits this long for its answer, then keeps the code. */
export const CARD_LOOKUP_MS = 10_000;

/** Which card a checked code gets for the connection and the answer so far. */
export function cardKind(input: { answer: CodeAnswer | null; online: boolean }): CardKind {
	const { answer, online } = input;
	if (answer === null) return online ? 'looking' : 'later';
	if (answer.status === 'unavailable') return 'later';
	return answer.status === 'off' ? 'byHand' : answer.status;
}

/** What the card's one button says. */
export function cardSaveLabel(kind: CardKind) {
	if (kind === 'inStock') return 'gifts.stock.scan.countNext';
	return kind === 'later' ? 'gifts.stock.scan.keepNext' : 'gifts.stock.scan.addNext';
}

/** The fields of the add, named as the stock form's; an add from a card is shared and names no day bought. */
export function cardFields(card: {
	code: string;
	answer: CodeAnswer | null;
	/** Typed where nothing is known. */
	name: string;
	count: number;
	place: string | null;
}): Record<string, string> {
	const { code, answer, name, count, place } = card;
	const fields: Record<string, string> = { ean: code, count: String(count) };
	// One more of a box keeps its title, place and description.
	if (answer?.status === 'inStock') return { ...fields, title: answer.item.title };
	const typed = answer?.status === 'found' ? answer.title : name;
	fields.title = titleToSave({ typedTitle: typed, text: code });
	if (place) fields.storedAt = place;
	if (answer?.status === 'found' && answer.description) fields.description = answer.description;
	return fields;
}
