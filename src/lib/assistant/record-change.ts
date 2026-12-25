import { valueFromForm } from '../gifts/value';
import type {
	PersonChange,
	PersonCommand,
	PersonField,
	Picks,
	RecordAction
} from './person-change';
import type { Proposal, RecordChangeKind } from './proposals';
import type { RecordEntry } from './records';

// A change to a record already there against the records found for it (docs/dev/02 §2.28.13): which one it means, and what it then sends.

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
	dateRemove: { action: 'date.remove', word: 'label' }
} as const satisfies Record<RecordChangeKind, { action: RecordAction; word: PersonField['name'] }>;

const REMOVALS: readonly RecordChangeKind[] = [
	'giftRemove',
	'todoRemove',
	'planRemove',
	'noteRemove',
	'dateRemove'
];

function result(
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
function titled(kind: RecordChangeKind, { title, also }: RecordEntry): PersonField {
	// A yearly date without a label is known by its kind alone.
	const name = also === null ? SHAPES[kind].word : 'kind';
	return REMOVALS.includes(kind)
		? { name, before: title, after: '', edit: null }
		: { name, before: null, after: title, edit: null };
}

function commandOf(
	kind: RecordChangeKind,
	contactId: string,
	id: string,
	extra: { storedAt: string | null; value: number | null; givenOn: string; occasion: string | null }
): PersonCommand {
	const ref = { contactId };
	switch (kind) {
		case 'giftBought': {
			const { storedAt, value } = extra;
			// Left out, the idea keeps the value it has.
			return {
				type: 'gift.markBought',
				payload: {
					...ref,
					giftId: id,
					bought: true,
					storedAt,
					...(value === null ? {} : { value })
				}
			};
		}
		case 'giftGiven':
			return {
				type: 'gift.markGiven',
				payload: { ...ref, giftId: id, givenOn: extra.givenOn, occasion: extra.occasion }
			};
		case 'giftRemove':
			return { type: 'gift.remove', payload: { ...ref, giftId: id } };
		case 'todoDone':
			return { type: 'todo.tick', payload: { ...ref, todoId: id } };
		case 'todoRemove':
			return { type: 'todo.remove', payload: { ...ref, todoId: id } };
		case 'planDone':
			return { type: 'plan.done', payload: { ...ref, planId: id } };
		case 'planRemove':
			return { type: 'plan.remove', payload: { ...ref, planId: id } };
		case 'noteRemove':
			return { type: 'note.remove', payload: { ...ref, noteId: id } };
		case 'dateRemove':
			return { type: 'date.remove', payload: { ...ref, dateId: id } };
	}
}

/** The id of the record a command of a record change names. */
export function recordIdOf({ payload }: PersonCommand): string | null {
	if ('giftId' in payload) return payload.giftId;
	if ('todoId' in payload) return payload.todoId;
	if ('planId' in payload) return payload.planId;
	if ('noteId' in payload) return payload.noteId;
	return 'dateId' in payload ? payload.dateId : null;
}

/** What the member may fill in on a gift bought. */
function boughtFields(picks: Picks): {
	fields: PersonField[];
	place: string;
	value: number | null | 'invalid';
} {
	const place = (picks.text('place') ?? '').trim();
	const typed = picks.text('value') ?? '';
	return {
		fields: [
			{ name: 'place', before: null, after: picks.text('place') ?? '', edit: 'text' },
			{ name: 'value', before: null, after: typed, edit: 'text' }
		],
		place,
		value: valueFromForm(typed)
	};
}

/** The records `proposal` may mean for `personId` as one change: the one found or picked, or what is wrong with there being none or several. */
export function recordChange(
	kind: RecordChangeKind,
	proposal: Proposal,
	personId: string,
	picks: Picks
): PersonChange {
	const entries = (personId && proposal.found?.[personId]) || [];
	if (entries.length === 0)
		return result(kind, [{ name: 'title', before: null, after: proposal.text, edit: null }], {
			blocked: 'noRecord'
		});
	const picked = entries.find(({ id }) => id === picks.choice('record'));
	const entry = entries.length === 1 ? entries[0] : picked;
	if (!entry)
		return result(
			kind,
			[
				{
					name: 'record',
					before: null,
					after: '',
					edit: entries.map(({ id, title }) => ({ value: id, label: title })),
					records: entries
				}
			],
			{ blocked: 'choose' }
		);
	const named = titled(kind, entry);
	if (kind === 'noteRemove' && !entry.mine)
		return result(
			kind,
			[named, { name: 'author', before: null, after: entry.author ?? '', edit: null }],
			{
				blocked: 'notMine'
			}
		);
	const base = { expect: entry.title };
	if (kind === 'giftBought') {
		const { fields, place, value } = boughtFields(picks);
		if (value === 'invalid')
			return result(kind, [named, ...fields], { ...base, blocked: 'badValue' });
		const command = commandOf(kind, personId, entry.id, {
			storedAt: place || null,
			value,
			givenOn: '',
			occasion: null
		});
		return result(kind, [named, ...fields], { ...base, command });
	}
	if (kind === 'giftGiven') {
		const day = (picks.day ?? proposal.day) || '';
		const occasion = picks.occasion === undefined ? proposal.occasion : picks.occasion;
		const fields: PersonField[] = [
			named,
			{ name: 'date', before: null, after: day, edit: 'day' },
			{ name: 'occasion', before: null, after: occasion ?? '', edit: null }
		];
		const extra = { fromIdea: entry.notedOn, ...base };
		if (!day) return result(kind, fields, { ...extra, blocked: 'checkDay' });
		const command = commandOf(kind, personId, entry.id, {
			storedAt: null,
			value: null,
			givenOn: day,
			occasion
		});
		return result(kind, fields, { ...extra, command });
	}
	const command = commandOf(kind, personId, entry.id, {
		storedAt: null,
		value: null,
		givenOn: '',
		occasion: null
	});
	return result(kind, [named], { ...base, command });
}
