import type { PersonChange, PersonField, RecordAction } from './person-change';
import type { RecordChangeKind } from './proposals';
import { titleShown, type RecordEntry } from './records';

// What a change to a record is called, and how its rows are put together.

/** What each change does and the field that names its record. */
const SHAPES = {
	giftBought: { action: 'gift.markBought', word: 'title' },
	giftGiven: { action: 'gift.markGiven', word: 'title' },
	giftRemove: { action: 'gift.remove', word: 'title' },
	todoDone: { action: 'todo.tick', word: 'task' },
	todoRemove: { action: 'todo.remove', word: 'task' },
	planDone: { action: 'plan.done', word: 'title' },
	planRemove: { action: 'plan.remove', word: 'title' },
	noteRemove: { action: 'note.remove', word: 'fact' },
	dateRemove: { action: 'date.remove', word: 'label' },
	giftAssign: { action: 'gift.assign', word: 'title' },
	giftEdit: { action: 'gift.edit', word: 'title' },
	todoEdit: { action: 'todo.edit', word: 'task' },
	planEdit: { action: 'plan.edit', word: 'title' },
	planBook: { action: 'plan.book', word: 'title' },
	stockGive: { action: 'stock.assign', word: 'title' },
	momentChange: { action: 'journal.edit', word: 'text' },
	momentRemove: { action: 'journal.remove', word: 'text' },
	noteChange: { action: 'note.edit', word: 'fact' }
} as const satisfies Record<RecordChangeKind, { action: RecordAction; word: PersonField['name'] }>;

const REMOVALS: readonly RecordChangeKind[] = [
	'giftRemove',
	'todoRemove',
	'planRemove',
	'noteRemove',
	'dateRemove',
	'momentRemove'
];

export function result(
	kind: RecordChangeKind,
	fields: PersonField[],
	rest: Partial<PersonChange> = {}
): PersonChange {
	return {
		action: SHAPES[kind].action,
		fields,
		expect: null,
		command: null,
		blocked: null,
		livesWith: [],
		...rest
	};
}

/** The record as a row names it: a removal shows it as taken off, any other change as it stands. */
export function titled(kind: RecordChangeKind, entry: RecordEntry): PersonField {
	const title = titleShown(entry);
	// A yearly date without a label is known by its kind alone.
	const name = entry.kindOnly ? 'kind' : SHAPES[kind].word;
	return REMOVALS.includes(kind)
		? { name, before: title, after: '', edit: null }
		: { name, before: null, after: title, edit: null };
}

/** Whom a gift assigned or given gets its givers from, and a group its further recipients, as the member settled them. */
export interface Alongside {
	giverId: string | null;
	otherIds: readonly string[];
	withUs: boolean;
	/** Somebody named beside them is still to be picked. */
	waiting?: boolean;
}
export const NOBODY_BESIDE: Alongside = { giverId: null, otherIds: [], withUs: false };

export const textField = (
	name: PersonField['name'],
	before: string | null,
	after: string
): PersonField => ({ name, before, after, edit: 'text' });
export const dayField = (
	name: PersonField['name'],
	before: string | null,
	after: string
): PersonField => ({ name, before, after, edit: 'day' });
