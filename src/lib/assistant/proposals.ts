import type { JsonCommand } from '../commands/commands';
import { foldName } from '../immich/match';
import type { AnswerItem, ReadAnswer } from './answer';
import { resolvePerson, type NameablePerson, type PersonChoice } from './people';
import { givenDay } from './when';

// The model decides nothing here: visibility is the composer's, the person whoever the member confirmed (docs/dev/02 §2.28.2).

/** One row of the proposal list. */
export interface Proposal extends Omit<AnswerItem, 'name' | 'ref' | 'giver'> {
	/** Stable within one answer, to tick and to key the row by. */
	key: string;
	person: PersonChoice;
	/** What a given gift's day may be corrected with; null on every other proposal. */
	dated: DayChoice | null;
	/** Who gives a gift, when someone other than the member does (§2.28.2); the row waits while open. */
	giver: PersonChoice | null;
	/** The value on record a person fact replaces, shown as old → new; null when nothing is on record (§2.28.10). */
	previous: string | null;
	/** A person fact or a given gift on an open person, weighed for each candidate, a birthday gift for anyone with a birthday on record: null where it says nothing new (§2.28.4). */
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

export interface Settled {
	/** Everyone the moment is about, each once: the moment's own people. */
	people: PersonChoice[];
	proposals: Proposal[];
}

/** What *Sort it out* hands the composer: the settled answer and what it needs to show it. */
export interface SortedOut extends Settled {
	/** Suggestions that did not read, so the member learns something was left out. */
	unread: number;
	/** The shown name of everyone the answer points at, settled or as a candidate. */
	names: Record<string, string>;
}

/** A given gift on the day its words of time name, `birthday` its recipient's; any other proposal as it is. */
export function datedGift(proposal: Proposal, birthday: string | null, today: string): Proposal {
	if (!proposal.given) return proposal;
	const { day, years } = givenDay(proposal.when, today, birthday);
	return { ...proposal, day, dated: { years, today } };
}

const sameChoice = (a: PersonChoice, b: PersonChoice) =>
	a.status === 'known'
		? b.status === 'known' && a.id === b.id
		: b.status === 'open' && foldName(a.said) === foldName(b.said);

export function settleAnswer(
	answer: ReadAnswer,
	people: readonly NameablePerson[],
	refs: ReadonlyMap<string, string>,
	named: readonly string[]
): Settled {
	const resolve = (said: string, ref: string | null) =>
		resolvePerson(people, refs, named, said, ref);
	// A ref that fits nobody, without a name, leaves nobody to ask about.
	const giverOf = (choice: PersonChoice) =>
		choice.status === 'open' && choice.said === '' ? null : choice;
	const proposals = answer.items.map(({ name, ref, giver, ...item }, index): Proposal => ({
		key: String(index),
		...item,
		dated: null,
		person: resolve(name, ref),
		giver: giver ? giverOf(resolve(giver.name, giver.ref)) : null,
		previous: null
	}));
	const everyone: PersonChoice[] = [];
	for (const choice of [
		...answer.people.map(({ name, ref }) => resolve(name, ref)),
		...proposals.flatMap((proposal) => [
			proposal.person,
			...(proposal.giver ? [proposal.giver] : [])
		])
	])
		if (!everyone.some((seen) => sameChoice(seen, choice))) everyone.push(choice);
	return { people: everyone, proposals };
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
			// A given gift always has its day; see `readAnswer`.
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
					// A read date always has its day; see `readAnswer`.
					date: day ?? '',
					recursYearly: true,
					remind: true
				}
			};
		}
		case 'birthday':
			// A birthday without a day is an age alone, an estimated year; see `readAnswer`.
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
