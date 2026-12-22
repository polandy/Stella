import type { JsonCommand } from '../commands/commands';
import type { ImportantDateKind } from '../dates/kinds';
import type { GiftOccasionPreset } from '../gifts/gifts';
import type { Distinction } from '../people/namesakes';
import type { PersonChoice } from './people';
import type { Action, Intent, NotYetAction, Relation } from './reading';
import { givenDay, resolveWhen } from './when';

// The model decides nothing here: visibility is the composer's, the person whoever the member confirmed (docs/dev/02 §2.28.2).

/** What the model may propose, each onto a command that already exists (§2.28.2). */
export const ITEM_KINDS = ['note', 'gift', 'todo', 'date', 'plan', 'birthday', 'school'] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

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
export interface Proposal extends Item {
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
}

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
}

/** One *Not possible here yet* line: whom it is about, and their page when Stella knows it. */
export interface NotYetLine {
	action: NotYetAction;
	name: string;
	other: string | null;
	personId: string | null;
}

/** The changes Stella cannot make yet, each said once. */
export function notYetLines({ notYet, names }: Pick<SortedOut, 'notYet' | 'names'>): NotYetLine[] {
	const nameOf = (choice: PersonChoice) =>
		choice.status === 'known' ? (names[choice.id] ?? choice.id) : choice.said;
	const lines = notYet.map(({ action, person, other }) => ({
		action,
		name: nameOf(person),
		other: other && nameOf(other),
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
export function commandOf(proposal: Proposal, contactId: string, frame: CommandFrame): JsonCommand {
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
