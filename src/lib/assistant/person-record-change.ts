import { NO_RECORDS, countsValue, totalOf, type PersonStanding } from '../commands/record-counts';
import { phrase } from '../i18n/phrase';
import type { PersonBlocked, PersonChange, PersonField, Picks } from './person-change';
import { ARCHIVED, NOBODY, type RecordedPerson } from './person-facts';
import type { PersonRecordKind } from './proposals';

// The person's record as a whole (docs/dev/02 §2.28.14): put out of the way, deleted for good, or folded into the other one they were entered as.

/** What such a change is weighed against, by id. */
export interface PersonRecordReads {
	records: Readonly<Record<string, RecordedPerson>>;
	standings: Readonly<Record<string, PersonStanding>>;
	member: MemberRights;
}

/** Who asks: only an admin deletes and merges, and never their own person. */
export interface MemberRights {
	isAdmin: boolean;
	selfId: string | null;
}

const UNREAD: PersonStanding = { visibility: 'shared', createdAt: 0, counts: NO_RECORDS };

/** The one with more records, the older one when equal; `a` when nothing tells them apart. */
export function survivorOf(
	a: string,
	b: string,
	standings: Readonly<Record<string, PersonStanding>>
): string {
	const one = standings[a] ?? UNREAD;
	const other = standings[b] ?? UNREAD;
	const more = totalOf(other.counts) - totalOf(one.counts);
	if (more !== 0) return more > 0 ? b : a;
	return other.createdAt < one.createdAt ? b : a;
}

/** What the member confirmed when a private person's records go to a shared one; another pair asks anew. */
export const revealOf = (keepId: string, mergedId: string) => `${mergedId} ${keepId}`;

const told = (name: PersonField['name'], after: string): PersonField => ({
	name,
	before: null,
	after,
	edit: null
});

/** Why a delete or a merge that ends `goesId` may not run; null when it may. */
const forbidden = ({ isAdmin, selfId }: MemberRights, goesId: string): PersonBlocked | null =>
	!isAdmin ? 'notAdmin' : goesId !== '' && goesId === selfId ? 'ownPerson' : null;

function archiveChange(contactId: string, person: RecordedPerson): PersonChange {
	return {
		action: 'person.archive',
		fields: [],
		expect: person.archived ? ARCHIVED : null,
		command: person.archived ? null : { type: 'contact.archive', payload: { contactId } },
		blocked: person.archived ? 'onRecord' : null,
		livesWith: []
	};
}

function deleteChange(contactId: string, { standings, member }: PersonRecordReads): PersonChange {
	const { counts } = standings[contactId] ?? UNREAD;
	const blocked = forbidden(member, contactId);
	return {
		action: 'person.delete',
		fields: [told('lost', countsValue(counts))],
		expect: countsValue(counts),
		command: blocked ? null : { type: 'contact.remove', payload: { contactId, counts } },
		blocked,
		livesWith: []
	};
}

function mergeChange(
	personId: string,
	otherId: string,
	{ records, standings, member }: PersonRecordReads,
	picks: Picks
): PersonChange {
	const base = { action: 'person.merge' as const, expect: null, livesWith: [] };
	if (!member.isAdmin) return { ...base, fields: [], command: null, blocked: 'notAdmin' };
	if (!personId || !otherId || personId === otherId)
		return { ...base, fields: [], command: null, blocked: 'other' };
	const picked = picks.choice('stays');
	const contactId =
		picked === personId || picked === otherId ? picked : survivorOf(personId, otherId, standings);
	const mergedId = contactId === personId ? otherId : personId;
	const nameOf = (id: string) => (records[id] ?? NOBODY).displayName;
	const names = { keep: nameOf(contactId), mergedAway: nameOf(mergedId) };
	const goes = standings[mergedId] ?? UNREAD;
	const stays = standings[contactId] ?? UNREAD;
	const reveals = goes.visibility === 'private' && stays.visibility === 'shared';
	const hides = goes.visibility === 'shared' && stays.visibility === 'private';
	const confirmReveal = reveals && picks.choice('reveal') === revealOf(contactId, mergedId);
	const blocked =
		forbidden(member, mergedId) ??
		(hides ? 'wouldHide' : reveals && !confirmReveal ? 'revealsPrivate' : null);
	return {
		...base,
		fields: [
			told('stays', names.keep),
			told('goes', names.mergedAway),
			told('joined', countsValue(goes.counts))
		],
		expect: countsValue(goes.counts),
		command: blocked
			? null
			: {
					type: 'contact.merge',
					payload: { contactId, mergedId, confirmReveal, counts: goes.counts }
				},
		blocked,
		merge: {
			keepId: contactId,
			mergedId,
			reveals,
			confirmed: confirmReveal,
			refusal: hides
				? phrase('errors.merge.wouldHide', names)
				: reveals
					? phrase('errors.merge.revealsPrivate', names)
					: null
		}
	};
}

export function personRecordChange(
	kind: PersonRecordKind,
	otherId: string,
	reads: PersonRecordReads,
	picks: Picks
): PersonChange {
	const { contactId } = picks;
	switch (kind) {
		case 'personArchive':
			return archiveChange(contactId, reads.records[contactId] ?? NOBODY);
		case 'personDelete':
			return deleteChange(contactId, reads);
		case 'personMerge':
			return mergeChange(contactId, otherId, reads, picks);
	}
}
