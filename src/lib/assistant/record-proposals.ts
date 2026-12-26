import { NO_ITEM } from './person-proposals';
import {
	isRecordChange,
	type Proposal,
	type RecordChangeKind,
	type SettledChange
} from './proposals';
import type { RecordKind, RecordStage } from './records';

// A change to a record already there as a proposal (docs/dev/02 §2.28.13): the words as said, the record found beside it.

const ALL: readonly RecordStage[] = ['open', 'bought', 'done'];

/** Which records each change may mean; a record already done is looked for only where the change removes it. */
const WANTED: Record<RecordChangeKind, { kind: RecordKind; stages: readonly RecordStage[] }> = {
	giftBought: { kind: 'gift', stages: ['open'] },
	giftGiven: { kind: 'gift', stages: ['open', 'bought'] },
	giftRemove: { kind: 'gift', stages: ALL },
	todoDone: { kind: 'todo', stages: ['open'] },
	todoRemove: { kind: 'todo', stages: ALL },
	planDone: { kind: 'plan', stages: ['open'] },
	planRemove: { kind: 'plan', stages: ALL },
	noteRemove: { kind: 'note', stages: ['open'] },
	dateRemove: { kind: 'date', stages: ['open'] }
};

/** What `proposal` may mean on record: a change to a record, or a gift given, which may mark an idea given instead. */
export function wantedOf({ kind, given }: Pick<Proposal, 'kind' | 'given'>) {
	if (kind === 'gift') return given ? WANTED.giftGiven : null;
	return isRecordChange(kind) ? WANTED[kind] : null;
}

/** Adds the change as a row about the record its text names; false without that text. */
export function addRecordChange(
	rows: Proposal[],
	kind: RecordChangeKind,
	{ text, said, person }: SettledChange
): boolean {
	const words = text.trim();
	if (!words) return false;
	rows.push({
		...NO_ITEM,
		kind,
		text: words,
		day: null,
		said,
		dated: null,
		key: String(rows.length),
		person
	});
	return true;
}

/** The gift or to-do a failed search offers to add, or a person archived rather than deleted; null for a change that has none. */
export function insteadOf(proposal: Proposal): Proposal | null {
	if (proposal.kind === 'giftBought') return { ...proposal, kind: 'gift' };
	if (proposal.kind === 'todoDone') return { ...proposal, kind: 'todo' };
	if (proposal.kind === 'personDelete') return { ...proposal, kind: 'personArchive' };
	return null;
}

/** A given gift beside exactly one idea of its title marks that idea given instead of adding another; one with a named giver stays a gift, which files the giver. */
export function markingIdea(proposal: Proposal, personId: string | null): Proposal {
	const ideas = (personId && proposal.found?.[personId]) || [];
	return proposal.kind === 'gift' && proposal.given && !proposal.giver && ideas.length === 1
		? { ...proposal, kind: 'giftGiven' }
		: proposal;
}
