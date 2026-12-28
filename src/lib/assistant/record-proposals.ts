import { NO_ITEM } from './person-proposals';
import type { PersonChoice } from './people';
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
	dateRemove: { kind: 'date', stages: ['open'] },
	giftAssign: { kind: 'gift', stages: ['open', 'bought'] },
	giftEdit: { kind: 'gift', stages: ALL },
	todoEdit: { kind: 'todo', stages: ['open'] },
	planEdit: { kind: 'plan', stages: ['open'] },
	planBook: { kind: 'plan', stages: ['open'] },
	stockGive: { kind: 'stock', stages: ['open'] },
	momentChange: { kind: 'moment', stages: ['open'] },
	momentRemove: { kind: 'moment', stages: ['open'] },
	noteChange: { kind: 'note', stages: ['open'] }
};

/** Found by its day too, so its words may be left out. */
export const isMomentChange = (kind: Proposal['kind']) =>
	kind === 'momentChange' || kind === 'momentRemove';

const IDEAS = { kind: 'gift', stages: ['open'] } as const;
const REWORDING: readonly RecordChangeKind[] = [
	'giftEdit',
	'todoEdit',
	'planEdit',
	'momentChange',
	'noteChange'
];
const DATED: readonly RecordChangeKind[] = [
	'todoEdit',
	'planEdit',
	'planBook',
	'momentChange',
	'momentRemove'
];

/** What `proposal` may mean on record: a change to a record, or a gift given, which may mark an idea given instead. */
export function wantedOf({ kind, given }: Pick<Proposal, 'kind' | 'given'>) {
	if (kind === 'gift') return given ? WANTED.giftGiven : null;
	// A group is weighed against the ideas its recipients have.
	if (kind === 'giftGroup') return IDEAS;
	return isRecordChange(kind) ? WANTED[kind] : null;
}

/** Adds the change as a row about the record its text names, or a moment its day does; false without either. */
export function addRecordChange(
	rows: Proposal[],
	kind: RecordChangeKind,
	change: SettledChange
): boolean {
	const { text, said, person, other, coGivers, withUs, day, month, occasion } = change;
	const [words = '', renamed = ''] = REWORDING.includes(kind)
		? text.split(/\s*(?:->|→)\s*/).map((part) => part.trim())
		: [text.trim()];
	if (!words && !(isMomentChange(kind) && day)) return false;
	const giver: PersonChoice | null = kind === 'giftAssign' ? other : null;
	rows.push({
		...NO_ITEM,
		kind,
		text: words,
		day: DATED.includes(kind) ? day : null,
		month: kind === 'planEdit' ? month : null,
		occasion: kind === 'stockGive' ? occasion : null,
		said,
		dated: null,
		key: String(rows.length),
		person,
		giver,
		...(renamed && { renamed }),
		...(coGivers && { coGivers }),
		...(withUs && { withUs })
	});
	return true;
}

/** The gift or to-do a failed search offers to add, or a person archived rather than deleted; null for a change that has none. */
export function insteadOf(proposal: Proposal): Proposal | null {
	if (proposal.kind === 'giftBought' || proposal.kind === 'giftAssign')
		return { ...proposal, kind: 'gift' };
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
