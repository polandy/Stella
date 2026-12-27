import { giversOf } from './givers';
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

type Givers = Pick<Proposal, 'giver' | 'coGivers' | 'withUs'>;

/** Those a gift is filed as given by, never the one it is for; the review holds a row back while one of them is open. */
export function filedGiversOf({ giver, coGivers = [], withUs }: Givers, contactId: string) {
	const named = (one: Proposal['giver']) =>
		one?.status === 'known' && one.id !== contactId ? [{ contactId: one.id }] : [];
	return giversOf(named(giver)[0] ?? null, coGivers.flatMap(named), withUs);
}

/** Whether a gift row is filed as kept from the member it is for. */
export function isSurpriseFor(
	proposal: Pick<Proposal, 'kind' | 'given' | 'day' | 'dated'> & Givers,
	contactId: string,
	{ visibility, keepFrom = [] }: Pick<CommandFrame, 'visibility' | 'keepFrom'>
): boolean {
	const { kind, given, day, dated } = proposal;
	const givenOn = given ? day : null;
	return (
		kind === 'gift' &&
		keepFrom.includes(contactId) &&
		startsAsSurprise({
			hasGiver: filedGiversOf(proposal, contactId).giver !== null,
			visibility,
			givenOn,
			// A given gift's day always comes with the today it was told from.
			today: dated?.today ?? givenOn ?? ''
		})
	);
}

/** Whom a gift row may be kept from, counting a person or giver still open (§2.28.2). */
export function mayBeKeptFrom(
	row: Pick<Proposal, 'kind' | 'given' | 'day' | 'dated' | 'person'> & Givers,
	{ visibility, keepFrom = [] }: Pick<CommandFrame, 'visibility' | 'keepFrom'>
): string[] {
	const { kind, person, giver, coGivers = [], given, day, dated } = row;
	const recipients = person.status === 'known' ? [person.id] : person.candidateIds;
	const keptFrom = recipients.filter((id) => keepFrom.includes(id));
	// A piece from the stock is a surprise whoever gives it and whenever; a private one would show too.
	if (kind === 'stockGive') return visibility === 'shared' ? keptFrom : [];
	if (kind !== 'gift') return [];
	const openGiver = [giver, ...coGivers].some((one) => one?.status === 'open');
	const givenOn = given ? day : null;
	return keptFrom.filter((id) =>
		startsAsSurprise({
			hasGiver: openGiver || filedGiversOf(row, id).giver !== null,
			visibility,
			givenOn,
			today: dated?.today ?? givenOn ?? ''
		})
	);
}

/** Whom a record the text means is already kept from; a group's gift counts for each member holding one of that title. */
export function keptByRecords(
	{ person, together = [], found = {} }: Pick<Proposal, 'person' | 'together' | 'found'>,
	{ visibility, keepFrom = [] }: Pick<CommandFrame, 'visibility' | 'keepFrom'>
): string[] {
	if (visibility !== 'shared') return [];
	const hidden = (id: string) => (found[id] ?? []).filter((one) => one.content?.hidden);
	const recipients = [person, ...together].flatMap((one) =>
		one.status === 'known' ? [one.id] : one.candidateIds
	);
	const titles = new Set(recipients.flatMap(hidden).map((one) => one.title));
	return keepFrom.filter((id) => hidden(id).some((one) => titles.has(one.title)));
}

/** What a gift row says it changes besides its fields. */
export function giftEffects(
	row: Pick<Proposal, 'kind' | 'given' | 'day' | 'dated' | 'person'> & Givers,
	frame: Pick<CommandFrame, 'visibility' | 'keepFrom'>
): Effect[] {
	if (row.kind !== 'gift' || row.person.status !== 'known') return [];
	const personId = row.person.id;
	return [
		...(row.given ? [{ type: 'given' as const, personId }] : []),
		...(isSurpriseFor(row, personId, frame) ? [{ type: 'surprise' as const, personId }] : [])
	];
}
