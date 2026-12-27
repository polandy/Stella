import { contactChange, contactRemovalChange } from './contact-change';
import type { PersonChoice } from './people';
import { deathChange, nameChange, type PersonChange, type Picks } from './person-change';
import {
	DECEASED,
	JOB_PARTS,
	NAME_PARTS,
	NOBODY,
	type RecordedField,
	type RecordedPerson
} from './person-facts';
import { groupsNow, membershipChange } from './memberships';
import {
	datedProposal,
	isAddedKind,
	isLinkKind,
	isMembership,
	isPersonRecord,
	isRecordChange,
	standsAlone,
	type Proposal,
	type SortedOut,
	type WeighedFact
} from './proposals';
import { isGender } from '../people/gender';
import { readCounts } from '../commands/record-counts';
import { descriptionChange, genderChange } from './profile-change';
import { personRecordChange } from './person-record-change';
import { addedChange, recordChange, recordIdOf, type Alongside } from './record-change';
import type { RecordEntry } from './records';
import { linkChange, linksNow } from './relation-change';
import type { Review, ReviewRow } from './review';
import { NO_LINKS } from './weigh-link';

// A change to the person against their record, as it was read or as a save found it (docs/dev/02 §2.28.11).

/** Where the review keeps what the member says of one field of a row. */
export const fieldKey = (key: string, field: string) => `${key}.${field}`;

export function changeOf(
	review: Review,
	proposal: Proposal,
	person: PersonChoice,
	other: PersonChoice | null = null,
	beside?: Alongside
): PersonChange | null {
	const { key, kind, text, day, said = '', contact, removal, dated } = proposal;
	const id = person.status === 'known' ? person.id : '';
	const record = review.sorted.records?.[id] ?? NOBODY;
	const picks: Picks = {
		contactId: id,
		text: (name) => review.edits[fieldKey(key, name)],
		choice: (name) => review.choices[fieldKey(key, name)],
		day: review.days[key],
		occasion: key in review.occasions ? review.occasions[key] : undefined
	};
	if (isRecordChange(kind)) return recordChange(kind, proposal, id, picks, beside);
	if (isAddedKind(kind)) return addedChange(kind, proposal, id, picks, beside);
	if (isPersonRecord(kind)) {
		const { records = {}, standings = {}, member = NO_RIGHTS } = review.sorted;
		const otherId = other?.status === 'known' ? other.id : '';
		return personRecordChange(kind, otherId, { records, standings, member }, picks);
	}
	if (isLinkKind(kind)) {
		const { relation = null, instead = null } = proposal;
		const link = { relation, instead, day, today: dated?.today ?? '' };
		const otherId = other?.status === 'known' ? other.id : '';
		return linkChange(kind, link, otherId, review.sorted.links ?? NO_LINKS, picks);
	}
	if (isMembership(kind))
		return membershipChange(kind, proposal.groups ?? [], picks, {
			text: proposal.text,
			renamed: proposal.renamed ?? ''
		});
	if (kind === 'name') return nameChange(text, said, record, picks);
	if (kind === 'death') return deathChange(day, dated?.today ?? '', record, picks);
	if (kind === 'describe') return descriptionChange(text, record, picks);
	if (kind === 'gender') return genderChange(text, record, picks);
	if (contact) return contactChange(contact, text, said, record, picks);
	return removal ? contactRemovalChange(removal, record, picks) : null;
}

/** Until the server says otherwise nobody may delete. */
const NO_RIGHTS = { isAdmin: false, selfId: null };

/** What a save found in place of a row's before, laid over the answer. */
export function sortedNow(
	sorted: SortedOut,
	{ key, kind, change, person }: Pick<ReviewRow, 'key' | 'kind' | 'change' | 'person'>,
	current: string | null
): SortedOut {
	if (!change || person.status !== 'known') return sorted;
	if (isRecordChange(kind)) {
		const id = change.command ? recordIdOf(change.command) : null;
		if (id !== null)
			return {
				...sorted,
				proposals: sorted.proposals.map((one) => foundNow(one, key, person.id, id, current))
			};
	}
	if (isLinkKind(kind))
		return { ...sorted, links: linksNow(sorted.links ?? NO_LINKS, key, change, current) };
	if (isMembership(kind)) {
		const proposals = sorted.proposals.map((one) =>
			one.key === key ? { ...one, groups: groupsNow(one.groups ?? [], change, current) } : one
		);
		return { ...sorted, proposals };
	}
	const counts = readCounts(current);
	const goesId = change.merge?.mergedId ?? person.id;
	const standing = sorted.standings?.[goesId];
	if (standsAlone({ kind }) && counts && standing)
		return {
			...sorted,
			standings: { ...sorted.standings, [goesId]: { ...standing, counts } }
		};
	const records = sorted.records ?? {};
	const now = recordNow(records[person.id] ?? NOBODY, key, change, current);
	return { ...sorted, records: { ...records, [person.id]: now } };
}

/** The record a save found gone, or under another title, as the row's records now stand. */
function foundNow(
	proposal: Proposal,
	key: string,
	personId: string,
	id: string,
	current: string | null
): Proposal {
	const found = proposal.found?.[personId];
	if (proposal.key !== key || !found) return proposal;
	const now = found.flatMap((entry) =>
		entry.id !== id
			? [entry]
			: current === null
				? []
				: [textNow(entry, current, proposal.kind === 'noteChange')]
	);
	return { ...proposal, found: { ...proposal.found, [personId]: now } };
}

/** A note's title comes with its text, on the last line, once a change sends both. */
function textNow(entry: RecordEntry, current: string, isEdit: boolean): RecordEntry {
	const cut = isEdit ? current.lastIndexOf('\n') : -1;
	return cut < 0
		? { ...entry, title: current }
		: { ...entry, title: current.slice(0, cut), also: current.slice(cut + 1) || null };
}

/** The person's record with what a save found in it for this change. */
function recordNow(
	person: RecordedPerson,
	key: string,
	{ command }: PersonChange,
	current: string | null
): RecordedPerson {
	const parts = current?.split('\n') ?? [];
	const partsOf = <P extends string>(names: readonly P[], sent: object) =>
		Object.fromEntries(
			names.filter((name) => name in sent).map((name, i) => [name, parts[i] || null])
		);
	switch (command?.type) {
		case 'contact.editName':
			return { ...person, ...partsOf(NAME_PARTS, command.payload) };
		case 'contact.setJob':
			return { ...person, ...partsOf(JOB_PARTS, command.payload) };
		case 'contact.setDeath':
			return {
				...person,
				deceased: current !== null,
				deathDay: current === DECEASED ? null : current
			};
		case 'contact.describe':
			return { ...person, description: current };
		case 'contact.setGender':
			return { ...person, gender: isGender(current) ? current : null };
		case 'contact.archive':
			return { ...person, archived: current !== null };
		case 'field.add': {
			if (current === null) return person;
			const { kind, label } = command.payload;
			const found: RecordedField = {
				...{ id: `found:${key}`, kind, label: label ?? null, value: current },
				unnamed: true
			};
			return { ...person, fields: [...person.fields, found] };
		}
		case 'field.edit':
		case 'field.remove':
			return { ...person, fields: valueNow(person.fields, command.payload.fieldId, current) };
		case 'home.changeLine':
			return { ...person, homes: valueNow(person.homes, command.payload.homeId, current) };
		default:
			return person;
	}
}

const valueNow = <T extends { id: string; value: string }>(
	all: readonly T[],
	id: string,
	value: string | null
): T[] => all.flatMap((one) => (one.id !== id ? [one] : value === null ? [] : [{ ...one, value }]));

/** A proposal on someone picked takes their weighing; null when it tells them nothing new. */
export function weighedFor(proposal: Proposal, person: PersonChoice): WeighedFact | null {
	if (person.status !== 'known') return proposal;
	if (proposal.byCandidate && person.id in proposal.byCandidate)
		return proposal.byCandidate[person.id] ?? null;
	if (proposal.person.status !== 'known' || proposal.person.id === person.id) return proposal;
	// Nobody weighed this one: the first person's old value and birthday are not theirs.
	const unweighed = { ...proposal, previous: null };
	if (proposal.dated) return datedProposal(unweighed, null, proposal.dated.today);
	return proposal.when === null ? unweighed : { ...unweighed, day: null };
}
