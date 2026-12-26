import type { JsonCommand } from '../commands/commands';
import type { ImportantDateKind } from '../dates/kinds';
import type { GiftOccasionPreset } from '../gifts/gifts';
import type { Distinction } from '../people/namesakes';
import type { PersonStanding } from '../commands/record-counts';
import type { MemberRights } from './person-record-change';
import type { ContactRemoval, ContactValue } from './contact-values';
import type { PersonChoice } from './people';
import type { Group } from './memberships';
import type { RecordedPerson } from './person-facts';
import type { Action, Intent, NotYetAction, Relation } from './reading';
import type { RecordEntry } from './records';
import type { LinkRecords } from './weigh-link';
import { givenDay, resolveWhen } from './when';

// The model decides nothing here: visibility is the composer's, the person whoever the member confirmed (docs/dev/02 §2.28.2).

/** What the model may propose, each onto a command that already exists (§2.28.2). */
export const ITEM_KINDS = ['note', 'gift', 'todo', 'date', 'plan', 'birthday', 'school'] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

/** Changes to the person itself, shown and sent as `person-facts.ts` and `contact-values.ts` work them out. */
export const PERSON_CHANGE_KINDS = ['name', 'contact', 'contactRemove', 'death'] as const;
export type PersonChangeKind = (typeof PERSON_CHANGE_KINDS)[number];
export const isPersonChange = (kind: ProposalKind): kind is PersonChangeKind =>
	PERSON_CHANGE_KINDS.some((one) => one === kind);

/** Changes to a link between two people, a circle or a tag (`relation-change.ts`, `memberships.ts`). */
const LINK_KINDS = ['link', 'linkEnd', 'linkRemove'] as const;
export type LinkKind = (typeof LINK_KINDS)[number];
const MEMBERSHIP_KINDS = ['circleJoin', 'circleLeave', 'tagAdd', 'tagRemove'] as const;
export type MembershipKind = (typeof MEMBERSHIP_KINDS)[number];
export type RelatedKind = LinkKind | MembershipKind;
/** Changes to a record already there: marked bought, given or done, or removed (`record-change.ts`). */
const RECORD_CHANGE_KINDS = [
	'giftBought',
	'giftGiven',
	'giftRemove',
	'todoDone',
	'todoRemove',
	'planDone',
	'planRemove',
	'noteRemove',
	'dateRemove'
] as const;
export type RecordChangeKind = (typeof RECORD_CHANGE_KINDS)[number];
export const isRecordChange = (kind: ProposalKind): kind is RecordChangeKind =>
	RECORD_CHANGE_KINDS.some((one) => one === kind);
/** The person's whole record put away, deleted or merged (`person-record-change.ts`). */
const PERSON_RECORD_KINDS = ['personArchive', 'personDelete', 'personMerge'] as const;
export type PersonRecordKind = (typeof PERSON_RECORD_KINDS)[number];
export const isPersonRecord = (kind: ProposalKind): kind is PersonRecordKind =>
	PERSON_RECORD_KINDS.some((one) => one === kind);
/** Cannot be taken back, so it is saved alone or not at all. */
export const standsAlone = ({ kind }: { kind: ProposalKind }): boolean =>
	kind === 'personDelete' || kind === 'personMerge';
export type ProposalKind =
	ItemKind | PersonChangeKind | RelatedKind | RecordChangeKind | PersonRecordKind;

export const isLinkKind = (kind: ProposalKind): kind is LinkKind =>
	LINK_KINDS.some((one) => one === kind);
export const isMembership = (kind: ProposalKind): kind is MembershipKind =>
	MEMBERSHIP_KINDS.some((one) => one === kind);
export const isRelated = (kind: ProposalKind): kind is RelatedKind =>
	isLinkKind(kind) || isMembership(kind);

const REMOVING: readonly ProposalKind[] = [
	'contactRemove',
	'linkRemove',
	'circleLeave',
	'tagRemove',
	'giftRemove',
	'todoRemove',
	'planRemove',
	'noteRemove',
	'dateRemove',
	'personDelete',
	'personMerge'
];
/** Whether the row takes something off; such a row never starts ticked. */
export const removes = ({ kind }: { kind: ProposalKind }) => REMOVING.includes(kind);

/** One proposal's own fields, before its person is settled. */
export interface Item {
	kind: ItemKind;
	text: string;
	/** `YYYY-MM-DD`; for a yearly date whose year is unknown, `--MM-DD`. */
	day: string | null;
	/** `YYYY-MM`, for an outing meant for a month. */
	month: string | null;
	/** The words of time its day still waits on a person for (`datedProposal`): a given gift's always, a to-do's or an outing's only when they name the birthday. */
	when: string | null;
	/** What a date is; set on a date only. */
	dateKind: ImportantDateKind | null;
	/** A gift already given, on `day`; every other item, and a wish, is false. */
	given: boolean;
	/** What a given gift was for, when the moment says; set on a given gift only. */
	occasion: GiftOccasionPreset | null;
	/** The age a birthday says the person is now. */
	age: number | null;
	/** A birthday's estimated birth year, set only when no day is said. */
	birthYear: string | null;
}

/** One row of the proposal list. */
export interface Proposal extends Omit<Item, 'kind'> {
	kind: ProposalKind;
	/** Stable within one answer, to tick and to key the row by. */
	key: string;
	person: PersonChoice;
	/** What a given gift's day may be corrected with; null on every other proposal. */
	dated: DayChoice | null;
	/** Who gives a gift, when someone other than the member does (§2.28.2); the row waits while open. */
	giver: PersonChoice | null;
	/** The value on record a person fact replaces, shown as old → new; null when nothing is on record (§2.28.10). */
	previous: string | null;
	/** A person fact, a given gift or a day told by a birthday, weighed for each candidate, a birthday's for anyone with one on record: null where it says nothing new (§2.28.4). */
	byCandidate?: Readonly<Record<string, WeighedFact | null>>;
	/** Of a change to the person: the member's own sentence that says it. */
	said?: string;
	/** What a contact change sets, by its text (`contactValueOf`). */
	contact?: ContactValue;
	/** The other end of a link; the row waits while open. */
	other?: PersonChoice;
	/** What the person is to the other, and what the text says they are not. */
	relation?: Relation | null;
	instead?: Relation | null;
	/** Of a link: words of time that name no whole day, so nothing keeps them. */
	timeLost?: string;
	/** Of a link: every link on record and the family it makes; sent once, on `SortedOut`. */
	links?: LinkRecords;
	/** Of a circle or a tag: those its name may mean. */
	groups?: Group[];
	/** What a removal names (`contactRemovalOf`). */
	removal?: ContactRemoval;
	/** Of a change to a record: the records of each person it may be about that its words fit (`findRecords`). */
	found?: Readonly<Record<string, RecordEntry[]>>;
	/** What is on record of everyone a change to the person may be about, as weighed; sent once, on `SortedOut`. */
	records?: Record<string, RecordedPerson>;
	/** What stands on everyone a delete or a merge may be about; sent once, on `SortedOut`. */
	standings?: Record<string, PersonStanding>;
}

/** A proposal a write command of its own exists for, one to one. */
export type ItemProposal = Proposal & { kind: ItemKind };

/** The other years a given gift's day may fall in, and the household's today its distance is told from. */
export interface DayChoice {
	/** The day in the year found, the one before and the one after; empty when the words leave no year open. */
	years: string[];
	today: string;
}

/** A proposal as weighed against one candidate's record. */
export type WeighedFact = Omit<Proposal, 'byCandidate'>;

/** One change a text asks for, its people and days settled (`settle`). */
export interface SettledChange<A extends Action = Action> {
	action: A;
	person: PersonChoice;
	/** A gift's giver, or the other end of a link; null when the text names none. */
	other: PersonChoice | null;
	relation: Relation | null;
	text: string;
	/** The words of time as written. */
	when: string | null;
	/** `YYYY-MM-DD`, or `--MM-DD` for a yearly day; null when only a birthday on record can tell. */
	day: string | null;
	month: string | null;
	occasion: Item['occasion'];
	/** The age a birthday says the person is now. */
	age: number | null;
	/** The link a corrected one replaces: *not the uncle*. */
	instead?: Relation | null;
	/** The member's own sentence that says it, or the whole text. */
	said: string;
}

/** What *Sort it out* hands the composer: the settled reading and what it needs to show it. */
export interface SortedOut {
	/** What the model takes the text for. */
	intent: Intent;
	/** Everyone the moment is about, each once: the moment's own people. */
	people: PersonChoice[];
	proposals: Proposal[];
	/** Changes the text asks for that Stella cannot make from here yet: said, never filed as something else. */
	notYet: SettledChange<NotYetAction>[];
	/** Suggestions that did not read, so the member learns something was left out. */
	unread: number;
	/** The shown name of everyone the answer points at, settled or as a candidate. */
	names: Record<string, string>;
	/** The line that tells a person apart, for everyone whose links or circles give one. */
	context: Record<string, Distinction>;
	/** What is on record of everyone the member may pick, read only for a change to a person. */
	records?: Record<string, RecordedPerson>;
	/** What stands on everyone the member may pick, read only for a change to a person's whole record. */
	standings?: Record<string, PersonStanding>;
	/** Set beside `standings`: what the member may do with a record. */
	member?: MemberRights;
	/** Every link the member may see, read only for a change to a link. */
	links?: LinkRecords;
	/** Circles and tags the text names that Stella does not know. */
	unknown?: UnknownGroup[];
}

/** A circle or a tag nobody has, with whom the text names it. */
export interface UnknownGroup {
	kind: 'circle' | 'tag';
	name: string;
	personId: string | null;
}

/** One *Not possible here yet* line: whom it is about, and their page when Stella knows it. */
export interface NotYetLine {
	action: NotYetAction;
	name: string;
	personId: string | null;
}

/** The changes Stella cannot make yet, each said once. */
export function notYetLines({ notYet, names }: Pick<SortedOut, 'notYet' | 'names'>): NotYetLine[] {
	const nameOf = (choice: PersonChoice) =>
		choice.status === 'known' ? (names[choice.id] ?? choice.id) : choice.said;
	const lines = notYet.map(({ action, person }) => ({
		action,
		name: nameOf(person),
		personId: person.status === 'known' ? person.id : null
	}));
	const said = lines.map((line) => JSON.stringify(line));
	return lines.filter((_, index) => said.indexOf(said[index] ?? '') === index);
}

/** A proposal on the day its words of time name, `birthday` its person's; one whose day needs nobody as it is. */
export function datedProposal(
	proposal: Proposal,
	birthday: string | null,
	today: string
): Proposal {
	if (proposal.given) {
		const { day, years } = givenDay(proposal.when, today, birthday);
		return { ...proposal, day, dated: { years, today } };
	}
	if (proposal.when === null || proposal.kind === 'gift') return proposal;
	return { ...proposal, day: resolveWhen(proposal.when, today, 'ahead', birthday).day };
}

export interface CommandFrame {
	id: string;
	issuedAt: number;
	/** The composer's: a private moment's spin-offs are private too (§2.28.2). */
	visibility: 'shared' | 'private';
}

/** The command a ticked proposal becomes, for `contactId` — the person the member confirmed. */
export function commandOf(
	proposal: ItemProposal,
	contactId: string,
	frame: CommandFrame
): JsonCommand {
	const { id, issuedAt, visibility } = frame;
	const { text, day, month } = proposal;
	switch (proposal.kind) {
		case 'note':
			return {
				id,
				issuedAt,
				type: 'note.add',
				payload: { contactId, body: text, visibility, isPinned: false }
			};
		case 'gift': {
			// A given gift always has its day; see `readItem`.
			const given = proposal.given && day !== null;
			// The review holds a row back while its giver is open.
			const giver =
				proposal.giver?.status === 'known' && proposal.giver.id !== contactId
					? { contactId: proposal.giver.id }
					: null;
			return {
				id,
				issuedAt,
				type: 'gift.add',
				payload: {
					contactId,
					state: given ? 'given' : 'idea',
					title: text,
					note: null,
					url: null,
					givenOn: given ? day : null,
					occasion: given ? proposal.occasion : null,
					when: null,
					visibility,
					giver,
					coGivers: []
				}
			};
		}
		case 'todo':
			return {
				id,
				issuedAt,
				type: 'todo.add',
				payload: { contactId, title: text, dueOn: day, visibility }
			};
		case 'date': {
			const kind = proposal.dateKind ?? 'custom';
			return {
				id,
				issuedAt,
				type: 'date.add',
				payload: {
					contactId,
					kind,
					label: kind === 'custom' ? text : null,
					// A read date always has its day; see `readItem`.
					date: day ?? '',
					recursYearly: true,
					remind: true
				}
			};
		}
		case 'birthday':
			// A birthday without a day is an age alone, an estimated year; see `readItem`.
			return day === null
				? {
						id,
						issuedAt,
						type: 'contact.birthEstimate',
						payload: { contactId, year: proposal.birthYear ?? '' }
					}
				: {
						id,
						issuedAt,
						type: 'date.add',
						payload: {
							contactId,
							kind: 'birthday',
							label: null,
							date: day,
							recursYearly: true,
							remind: true
						}
					};
		case 'school':
			return {
				id,
				issuedAt,
				type: 'field.add',
				payload: { contactId, kind: 'school', label: null, value: text }
			};
		case 'plan': {
			const when = day
				? { kind: 'on_date' as const, on: day }
				: month
					? { kind: 'in_month' as const, on: month }
					: null;
			return {
				id,
				issuedAt,
				type: 'plan.add',
				payload: { contactId, title: text, note: null, url: null, when, visibility }
			};
		}
	}
}
