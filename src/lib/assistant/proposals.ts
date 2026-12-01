import type { JsonCommand } from '../commands/commands';
import { foldName } from '../immich/match';
import type { AnswerItem, ReadAnswer } from './answer';
import { resolvePerson, type NameablePerson, type PersonChoice } from './people';

/*
 * From a read answer to what the member ticks (docs/dev/02 §2.28.2): each item with its person
 * settled or left open, and, once ticked, the existing command it becomes. The model decides
 * nothing here — visibility is the composer's, and the person is whoever the member confirmed.
 * Pure and client-safe.
 */

/** One row of the proposal list. */
export interface Proposal extends Omit<AnswerItem, 'name' | 'ref'> {
	/** Stable within one answer, to tick and to key the row by. */
	key: string;
	person: PersonChoice;
}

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
	const proposals = answer.items.map(({ name, ref, ...item }, index): Proposal => ({
		key: String(index),
		...item,
		person: resolve(name, ref)
	}));
	const everyone: PersonChoice[] = [];
	for (const choice of [
		...answer.people.map(({ name, ref }) => resolve(name, ref)),
		...proposals.map((proposal) => proposal.person)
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
		case 'gift':
			return {
				id,
				issuedAt,
				type: 'gift.add',
				payload: {
					contactId,
					state: 'idea',
					title: text,
					note: null,
					url: null,
					givenOn: null,
					occasion: null,
					when: null,
					visibility
				}
			};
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
