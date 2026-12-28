import { valueFromForm } from '../gifts/value';
import { journalEntryPath } from '../people/sections';
import type { PersonChange, PersonCommand, PersonField, Picks } from './person-change';
import type { Proposal, RecordChangeKind } from './proposals';
import { ownTextChange } from './own-text-change';
import { isMomentChange } from './record-proposals';
import { rewrite } from './record-rewrite';
import { titleShown } from './records';
import { NOBODY_BESIDE, result, titled, type Alongside } from './record-shapes';

export { addedChange } from './added-change';
export type { Alongside } from './record-shapes';

// A change to a record already there against the records found for it (docs/dev/02 §2.28.13): which one it means, and what it then sends.

/** The kinds `commandOf` sends with nothing but the record and the day. */
type SimpleKind = Exclude<
	RecordChangeKind,
	| 'giftAssign'
	| 'giftEdit'
	| 'todoEdit'
	| 'planEdit'
	| 'planBook'
	| 'stockGive'
	| 'momentChange'
	| 'noteChange'
>;

function commandOf(
	kind: SimpleKind,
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
		case 'momentRemove':
			return { type: 'journal.remove', payload: { ...ref, entryId: id } };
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
	if ('entryId' in payload) return payload.entryId;
	if ('stockItemId' in payload) return payload.stockItemId;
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

/** Only the author changes or removes these. */
const AUTHORED: readonly RecordChangeKind[] = [
	'noteRemove',
	'noteChange',
	'momentChange',
	'momentRemove'
];

/** What nothing was found by: a moment's day where one was said, else the words. */
const soughtBy = ({ kind, text, day }: Proposal): PersonField =>
	isMomentChange(kind) && day
		? { name: 'date', before: null, after: day, edit: null }
		: { name: 'title', before: null, after: text, edit: null };

/** The records `proposal` may mean for `personId` as one change: the one found or picked, or what is wrong with there being none or several. */
export function recordChange(
	kind: RecordChangeKind,
	proposal: Proposal,
	personId: string,
	picks: Picks,
	beside: Alongside = NOBODY_BESIDE
): PersonChange {
	const entries = (personId && proposal.found?.[personId]) || [];
	if (entries.length === 0) return result(kind, [soughtBy(proposal)], { blocked: 'noRecord' });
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
					edit: entries.map((one) => ({ value: one.id, label: titleShown(one) })),
					records: entries
				}
			],
			{ blocked: 'choose' }
		);
	const named = titled(kind, entry);
	if (AUTHORED.includes(kind) && !entry.mine)
		return result(
			kind,
			[named, { name: 'author', before: null, after: entry.author ?? '', edit: null }],
			{
				blocked: 'notMine'
			}
		);
	if (kind === 'momentRemove' && entry.content?.photos)
		return result(kind, [named], {
			blocked: 'hasPhotos',
			page: journalEntryPath(personId, entry.id)
		});
	const base = { expect: entry.title };
	switch (kind) {
		case 'giftAssign':
		case 'giftEdit':
		case 'todoEdit':
		case 'planEdit':
		case 'planBook':
		case 'stockGive':
			return rewrite(kind, proposal, personId, entry, picks, beside);
		case 'momentChange':
		case 'noteChange':
			return ownTextChange(kind, proposal, personId, entry, picks);
	}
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
