import {
	CURRENT_RELATIONSHIP_STATUS,
	FORMER_RELATIONSHIP_STATUS,
	type TieStatus
} from '../relationships/status';
import { tieReading, type LifeFacts } from '../relationships/widowed';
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
	seenFromOther,
	worksOut,
	type LinkEnd,
	type RecordedLink,
	type RecordedTie,
	type WorkedOut
} from './relations';

// What a change to a link shows on both pages and sends (docs/dev/02 §2.28.12), worked out from the reading, the links and the member's choices alone.

/** Every link the member may see, and who is a he or a she; sent once with the answer. */
export interface LinkRecords {
	ties: RecordedTie[];
	/** Absent for whoever's gender is not on record. */
	variants: Record<string, KinVariant>;
	/** Whoever has died, by whom a partnership reads widowed. */
	lives: Record<string, LifeFacts>;
}
export const NO_LINKS: LinkRecords = { ties: [], variants: {}, lives: {} };

/** What the server weighed for two people the text may mean. */
export interface WeighedPair {
	workedOut: WorkedOut | null;
	/** Why a write would be refused today, by the link it would change or `NEW_LINK`. */
	refused: Record<string, string>;
}
export const pairKey = (a: string, b: string) => `${a} ${b}`;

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
	weighed: WeighedPair | undefined;
}

const ALIVE: LifeFacts = { isDeceased: false, deathDate: null };
const readingOf = (end: LinkEnd, { personId, otherId, records: { lives } }: Between): TieStatus =>
	tieReading(end, lives[personId] ?? ALIVE, lives[otherId] ?? ALIVE).reading;

/** `end` in the words of a page that is about `of`. */
const wordOf = (end: LinkEnd, of: string, at: Between): LinkWord => ({
	...end,
	variant: at.records.variants[of] ?? 'neutral',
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

function setChange(
	{ relation, instead }: SaidLink,
	links: RecordedLink[],
	picks: Picks,
	at: Between
): PersonChange {
	const action = 'relationship.set' as const;
	if (!relation) return { ...NOTHING, action, blocked: 'choose' };
	const { contactId } = picks;
	const workedOut = at.weighed?.workedOut ?? null;
	const plan = planLink(
		relation,
		instead,
		links,
		(one) => readingOf(one, at) !== FORMER_RELATIONSHIP_STATUS
	);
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
	const refusal = at.weighed?.refused[choice] ?? null;
	const held = refusal
		? ({ blocked: 'refused', command: null } as const)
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
								sinceDate: target.sinceDate,
								untilDate: target.status === CURRENT_RELATIONSHIP_STATUS ? target.untilDate : null,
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
								...{ description: null, sinceDate: null, untilDate: null },
								...{ status: null, parentKind: null }
							}
						} as const)
			};
	return {
		...{ action, fields, livesWith: [], ...held },
		expect: target ? linkValue(target) : null,
		link: { ...link, refusal }
	};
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
	const stands = { workedOut: at.weighed?.workedOut ?? null, doubtful: false, refusal: null };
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
	const stands = { workedOut: at.weighed?.workedOut ?? null, doubtful: false, refusal: null };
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
	pairs: Record<string, WeighedPair>,
	picks: Picks
): PersonChange {
	const { contactId } = picks;
	if (!otherId || !contactId || otherId === contactId)
		return { ...NOTHING, action: ACTIONS[kind], blocked: 'other' };
	const links = linksBetween(records.ties, contactId, otherId);
	const at = { personId: contactId, otherId, records, weighed: pairs[pairKey(contactId, otherId)] };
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
