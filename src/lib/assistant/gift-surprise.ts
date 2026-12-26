import type { Effect } from './preview-types';
import type { CommandFrame, Proposal } from './proposals';

// A gift row somebody gives, for another member: kept from them, and saying so (docs/dev/02 §2.28.2).

/** Whether a gift noted for another member starts kept from them (§2.25.12, D4): a shared one somebody gives, still to come. */
export const startsAsSurprise = (gift: {
	hasGiver: boolean;
	visibility: 'shared' | 'private';
	/** The day it was or will be given; null for an idea. */
	givenOn: string | null;
	today: string;
}): boolean =>
	gift.hasGiver &&
	gift.visibility === 'shared' &&
	(gift.givenOn === null || gift.givenOn > gift.today);

/** The giver a gift is filed with; the review holds a row back while its giver is open. */
export const filedGiverOf = ({ giver }: Pick<Proposal, 'giver'>, contactId: string) =>
	giver?.status === 'known' && giver.id !== contactId ? { contactId: giver.id } : null;

/** Whether a gift row is filed as kept from the member it is for. */
export function isSurpriseFor(
	proposal: Pick<Proposal, 'kind' | 'given' | 'day' | 'dated' | 'giver'>,
	contactId: string,
	{ visibility, keepFrom = [] }: Pick<CommandFrame, 'visibility' | 'keepFrom'>
): boolean {
	const { kind, given, day, dated } = proposal;
	const givenOn = given ? day : null;
	return (
		kind === 'gift' &&
		keepFrom.includes(contactId) &&
		startsAsSurprise({
			hasGiver: filedGiverOf(proposal, contactId) !== null,
			visibility,
			givenOn,
			// A given gift's day always comes with the today it was told from.
			today: dated?.today ?? givenOn ?? ''
		})
	);
}

/** What a gift row says it changes besides its fields. */
export function giftEffects(
	row: Pick<Proposal, 'kind' | 'given' | 'day' | 'dated' | 'giver' | 'person'>,
	frame: Pick<CommandFrame, 'visibility' | 'keepFrom'>
): Effect[] {
	if (row.kind !== 'gift' || row.person.status !== 'known') return [];
	const personId = row.person.id;
	return [
		...(row.given ? [{ type: 'given' as const, personId }] : []),
		...(isSurpriseFor(row, personId, frame) ? [{ type: 'surprise' as const, personId }] : [])
	];
}
