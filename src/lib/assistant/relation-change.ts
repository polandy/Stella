import {
	CURRENT_RELATIONSHIP_STATUS,
	FORMER_RELATIONSHIP_STATUS,
	type TieStatus
} from '../relationships/status';
import { tieReading } from '../relationships/widowed';
import type { KinVariant } from '../kinship/kinship';
import type { PersonChange, PersonField, PersonOption, Picks } from './person-change';
import type { LinkKind } from './proposals';
import type { Relation } from './reading';
import {
	choiceOf,
	contradicts,
	endingLinks,
	endOf,
	linkFrom,
	linksBetween,
	linkValue,
	NEW_LINK,
	planLink,
	removableLinks,
	RELATION_TYPES,
	seenFromOther,
	worksOut,
	type LinkEnd,
	type RecordedLink
} from './relations';
import { lifeOf, refusalOf, variantOf, workedOutBetween, type LinkRecords } from './weigh-link';

// What a change to a link shows on both pages and sends (docs/dev/02 §2.28.12), worked out from the reading, the links and the member's choices alone.

/** A link as one page says it: the other person's role, by their gender, and how the tie reads. */
export interface LinkWord extends LinkEnd {
	variant: KinVariant;
	reading: TieStatus;
}
const said = (words: readonly LinkWord[]) => JSON.stringify(words);

/** What was said of a link, as its proposal keeps it. */
export interface SaidLink {
	relation: Relation | null;
	/** The link the text says it is not. */
	instead: Relation | null;
	day: string | null;
	today: string;
}

interface Between {
	personId: string;
	otherId: string;
	records: LinkRecords;
}

const readingOf = (end: LinkEnd, { personId, otherId, records }: Between): TieStatus =>
	tieReading(end, lifeOf(records, personId), lifeOf(records, otherId)).reading;
const workedOutIn = ({ records, personId, otherId }: Between) =>
	workedOutBetween(records, personId, otherId);

/** `end` in the words of a page that is about `of`. */
const wordOf = (end: LinkEnd, of: string, at: Between): LinkWord => ({
	...end,
	variant: variantOf(at.records, of),
	reading: readingOf(end, at)
});

/** The two lines of one link: what each page says of the other person. */
function pageFields(
	before: readonly LinkEnd[],
	after: readonly LinkEnd[],
	between: Between,
	edit: PersonOption[] | null = null,
	choice = ''
): PersonField[] {
	const { personId, otherId } = between;
	const at = (ends: readonly LinkEnd[], of: string) =>
		said(ends.map((end) => wordOf(end, of, between)));
	const flipped = (ends: readonly LinkEnd[]) => ends.map(seenFromOther);
	const line = (ends: readonly LinkEnd[], of: string) => (ends.length > 0 ? at(ends, of) : null);
	return [
		{
			name: 'atPerson',
			before: line(before, otherId),
			after: edit ? choice : (line(after, otherId) ?? ''),
			edit,
			page: personId,
			about: otherId
		},
		{
			name: 'atOther',
			before: line(flipped(before), personId),
			after: line(flipped(after), personId) ?? '',
			edit: null,
			page: otherId,
			about: personId
		}
	];
}

const NOTHING = { fields: [], expect: null, command: null, livesWith: [] };

/** The answers to which link changes, each as the page would then read. */
function optionsOf(
	links: readonly RecordedLink[],
	beside: boolean,
	next: LinkEnd,
	at: Between
): PersonOption[] {
	const word = (end: LinkEnd) => wordOf(end, at.otherId, at);
	const kept = (id: string) => links.filter((link) => link.id !== id).map(word);
	return [
		...links.map((link) => ({ value: link.id, label: said([...kept(link.id), word(next)]) })),
		...(beside ? [{ value: NEW_LINK, label: said([...links.map(word), word(next)]) }] : [])
	];
}

function setChange(said: SaidLink, links: RecordedLink[], picks: Picks, at: Between): PersonChange {
	const action = 'relationship.set' as const;
	const { relation, instead, today } = said;
	if (!relation) return { ...NOTHING, action, blocked: 'choose' };
	const { contactId } = picks;
	const workedOut = workedOutIn(at);
	const plan = planLink(
		relation,
		instead,
		links,
		(one) => readingOf(one, at) !== FORMER_RELATIONSHIP_STATUS
	);
	// The right link is there already: only the wrong one beside it is left to take off.
	if (plan.onRecord && plan.changes.length > 0)
		return removeChange({ ...said, relation: null }, plan.changes, picks, at);
	const next = endOf(relation);
	const link = { workedOut, doubtful: contradicts(relation, workedOut), refusal: null };
	if (plan.onRecord || worksOut(relation, workedOut)) {
		const fields = pageFields([], [next], at);
		return { ...NOTHING, action, fields, blocked: 'onRecord', link };
	}
	const { changes } = plan;
	const options = optionsOf(changes, plan.beside, next, at);
	const picked = picks.choice('atPerson');
	const choice = options.some(({ value }) => value === picked) ? (picked ?? null) : plan.choice;
	const target = changes.find(({ id }) => id === choice);
	const after = choice === null ? [] : [...changes.filter(({ id }) => id !== choice), next];
	const fields = pageFields(changes, after, at, options.length > 1 ? options : null, choice ?? '');
	if (choice === null) return { ...NOTHING, action, fields, blocked: 'choose', link };
	const refusal = refusalOf(at.records, relation, [contactId, at.otherId], target?.id);
	const since = sinceOf(said, target, picks);
	const sinceDate = since ? since.after || null : (target?.sinceDate ?? null);
	const held = refusal
		? ({ blocked: 'refused', command: null } as const)
		: since && since.after > today
			? ({ blocked: 'checkDay', command: null } as const)
			: {
					blocked: null,
					command: target
						? ({
								type: 'relationship.edit',
								payload: {
									contactId,
									relationshipId: target.id,
									typeChoice: choiceOf(relation),
									description: target.description,
									sinceDate,
									untilDate:
										target.status === CURRENT_RELATIONSHIP_STATUS ? target.untilDate : null,
									status: CURRENT_RELATIONSHIP_STATUS,
									parentKind: null
								}
							} as const)
						: ({
								type: 'relationship.add',
								payload: {
									contactId,
									targetId: at.otherId,
									typeChoice: choiceOf(relation),
									...{ description: null, sinceDate, untilDate: null },
									...{ status: null, parentKind: null }
								}
							} as const)
				};
	return {
		...{ action, fields: since ? [...fields, since] : fields, livesWith: [], ...held },
		expect: target ? linkValue(target) : null,
		link: { ...link, refusal }
	};
}

/** The day a couple, a friendship or work began, once the text says one; a family link needs none. */
function sinceOf(
	{ relation, day }: SaidLink,
	target: RecordedLink | undefined,
	picks: Picks
): PersonField | null {
	if (!relation || day === null || RELATION_TYPES[relation].category === 'family') return null;
	const after = picks.day ?? day;
	const before = target?.sinceDate ?? null;
	return { name: 'since', before: before === after ? null : before, after, edit: 'day' };
}

/** The one link of `fits` a removal or an ending is about, asked for while there are several. */
function oneOf(fits: readonly RecordedLink[], picks: Picks, at: Between) {
	const picked = fits.find(({ id }) => id === picks.choice('which'));
	const which: PersonField[] =
		fits.length > 1
			? [
					{
						name: 'which',
						before: null,
						after: picked?.id ?? '',
						edit: fits.map((link) => ({
							value: link.id,
							label: said([wordOf(link, at.otherId, at)])
						}))
					}
				]
			: [];
	return { link: fits.length === 1 ? fits[0] : picked, which };
}

function endChange(
	{ relation, day, today }: SaidLink,
	links: RecordedLink[],
	picks: Picks,
	at: Between
): PersonChange {
	const action = 'relationship.end' as const;
	const { contactId } = picks;
	const stands = { workedOut: workedOutIn(at), doubtful: false, refusal: null };
	const fits = endingLinks(relation, links);
	const { link, which } = oneOf(fits, picks, at);
	if (!link)
		return {
			...{ ...NOTHING, action, fields: which, link: stands },
			blocked: fits.length > 0 ? 'choose' : 'noLink'
		};
	const untilDate = (picks.day ?? day) || null;
	const ended = { ...link, status: FORMER_RELATIONSHIP_STATUS, untilDate };
	const wrongDay = untilDate !== null && (untilDate > today || (link.sinceDate ?? '') > untilDate);
	return {
		action,
		fields: [
			...which,
			...pageFields([link], [ended], at),
			{ name: 'ended', before: null, after: untilDate ?? '', edit: 'day' }
		],
		expect: linkValue(link),
		command: wrongDay
			? null
			: {
					type: 'relationship.edit',
					payload: {
						contactId,
						relationshipId: link.id,
						typeChoice: null,
						description: link.description,
						sinceDate: link.sinceDate,
						untilDate,
						status: FORMER_RELATIONSHIP_STATUS,
						parentKind: link.parentKind
					}
				},
		blocked: wrongDay ? 'checkDay' : null,
		livesWith: [],
		link: stands
	};
}

function removeChange(
	{ relation }: SaidLink,
	links: RecordedLink[],
	picks: Picks,
	at: Between
): PersonChange {
	const action = 'relationship.remove' as const;
	const { contactId } = picks;
	const stands = { workedOut: workedOutIn(at), doubtful: false, refusal: null };
	const fits = removableLinks(relation, links);
	const { link, which } = oneOf(fits, picks, at);
	if (!link)
		return {
			...{ ...NOTHING, action, fields: which, link: stands },
			blocked: fits.length > 0 ? 'choose' : 'noLink'
		};
	return {
		action,
		fields: [...which, ...pageFields([link], [], at)],
		expect: linkValue(link),
		command: { type: 'relationship.remove', payload: { contactId, relationshipId: link.id } },
		blocked: null,
		livesWith: [],
		link: stands
	};
}

const CHANGES = { link: setChange, linkEnd: endChange, linkRemove: removeChange } as const;
const ACTIONS = {
	link: 'relationship.set',
	linkEnd: 'relationship.end',
	linkRemove: 'relationship.remove'
} as const;

/** The change to the link between the row's person and `otherId`, who is `''` until known. */
export function linkChange(
	kind: LinkKind,
	link: SaidLink,
	otherId: string,
	records: LinkRecords,
	picks: Picks
): PersonChange {
	const { contactId } = picks;
	if (!otherId || !contactId || otherId === contactId)
		return { ...NOTHING, action: ACTIONS[kind], blocked: 'other' };
	const links = linksBetween(records.ties, contactId, otherId);
	const at = { personId: contactId, otherId, records };
	return CHANGES[kind](link, links, picks, at);
}

/** The links with what a save found in place of the one `change` was about; `current` is null once it is gone. */
export function linksNow(
	records: LinkRecords,
	key: string,
	{ command, action }: PersonChange,
	current: string | null
): LinkRecords {
	if (command?.type === 'relationship.edit' || command?.type === 'relationship.remove') {
		const { relationshipId, contactId } = command.payload;
		const ties = records.ties.flatMap((tie) => {
			if (tie.id !== relationshipId) return [tie];
			if (current === null) return [];
			const own = tie.a === contactId;
			const now = linkFrom(own ? tie : seenFromOther(tie), current);
			return [own ? now : seenFromOther(now)];
		});
		return { ...records, ties };
	}
	if (command?.type !== 'relationship.add' || current === null || action !== 'relationship.set')
		return records;
	const { contactId: a, targetId: b } = command.payload;
	const found = linkFrom({ id: `found:${key}` }, current);
	return { ...records, ties: [...records.ties, { ...found, a, b }] };
}
