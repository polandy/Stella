import { giversOf } from './givers';
import { STOCK_OCCASIONS, type StockOccasion } from '../gifts/stock-assign';
import type { When } from '../when/when';
import type { PersonChange, PersonCommand, PersonField, Picks } from './person-change';
import type { Proposal } from './proposals';
import type { RecordEntry } from './records';
import { dayField, result, textField, type Alongside } from './record-shapes';

// A record reworded, moved, assigned or booked, and a piece handed out of the stock (docs/dev/02 §2.28.14).

export type RewrittenKind =
	'giftAssign' | 'giftEdit' | 'todoEdit' | 'planEdit' | 'planBook' | 'stockGive';

/** A gift's when is never a month, an outing's never a Christmas age. */
const giftWhenOf = (when: When | null | undefined) =>
	when && when.kind !== 'in_month' ? when : null;
function planWhenOf(when: When | null | undefined) {
	if (!when || when.kind === 'christmas_at_age' || when.kind === 'later') return null;
	if (when.kind === 'on_date' || when.kind === 'in_month') return when;
	const kind: 'from_age' | 'at_age' = when.kind === 'from_age' ? 'from_age' : 'at_age';
	return { kind, age: when.age };
}

/** The day of a when that names one, `''` for any other. */
const dayOfWhen = (when: When | null | undefined): string =>
	when?.kind === 'on_date' ? when.on : when?.kind === 'in_month' ? when.on : '';

/** A record rewritten, assigned or booked, or a stock item handed over. */
export function rewrite(
	kind: RewrittenKind,
	proposal: Proposal,
	contactId: string,
	entry: RecordEntry,
	picks: Picks,
	beside: Alongside
): PersonChange {
	const content = entry.content ?? {};
	const visibility = content.visibility ?? 'shared';
	const base = { expect: entry.title };
	const named = (name: PersonField['name']): PersonField => ({
		name,
		before: null,
		after: entry.title,
		edit: null
	});
	const ref = { contactId };
	switch (kind) {
		case 'giftAssign': {
			const { giverId, otherIds, withUs } = beside;
			const givers = giversOf(
				giverId ? { contactId: giverId } : null,
				otherIds.map((id) => ({ contactId: id })),
				withUs
			);
			const fields = [named('title')];
			const givenBy = content.givers?.join(', ') || null;
			if (!givers.giver) return result(kind, fields, { ...base, givenBy, blocked: 'noGiver' });
			const command: PersonCommand = {
				type: 'gift.assign',
				payload: {
					...ref,
					giftId: entry.id,
					...givers,
					// It keeps its time.
					when: giftWhenOf(content.when),
					hiddenFromRecipient: content.hidden
				}
			};
			return result(kind, fields, { ...base, givenBy, command });
		}
		case 'giftEdit': {
			const title = (picks.text('title') ?? proposal.renamed ?? entry.title).trim();
			const fields = [textField('title', entry.title, picks.text('title') ?? title)];
			if (!title) return result(kind, fields, { ...base, blocked: 'empty' });
			if (title === entry.title) return result(kind, fields, { ...base, blocked: 'onRecord' });
			const command: PersonCommand = {
				type: 'gift.edit',
				payload: {
					...ref,
					giftId: entry.id,
					title,
					note: content.note ?? null,
					url: content.url ?? null,
					givenOn: content.givenOn ?? null,
					occasion: content.occasion ?? null,
					visibility,
					hiddenFromRecipient: content.hidden,
					value: content.value ?? null,
					when: giftWhenOf(content.when)
				}
			};
			return result(kind, fields, { ...base, command });
		}
		case 'todoEdit': {
			const typed = picks.text('task') ?? proposal.renamed ?? entry.title;
			const due = picks.day ?? proposal.day ?? content.dueOn ?? '';
			const fields = [
				textField('task', entry.title, typed),
				// Cleared, the field stays so that a day can be picked again.
				...(due || content.dueOn || picks.day !== undefined
					? [dayField('date', content.dueOn ?? null, due)]
					: [])
			];
			const title = typed.trim();
			if (!title) return result(kind, fields, { ...base, blocked: 'empty' });
			if (title === entry.title && due === (content.dueOn ?? ''))
				return result(kind, fields, { ...base, blocked: 'onRecord' });
			const command: PersonCommand = {
				type: 'todo.edit',
				payload: { ...ref, todoId: entry.id, title, dueOn: due || null, visibility }
			};
			return result(kind, fields, { ...base, command });
		}
		case 'planEdit': {
			const typed = picks.text('title') ?? proposal.renamed ?? entry.title;
			const picked = picks.day ?? proposal.day;
			const when: When | null = picked
				? { kind: 'on_date', on: picked }
				: picks.day === undefined && proposal.month
					? { kind: 'in_month', on: proposal.month }
					: (content.when ?? null);
			const was = dayOfWhen(content.when);
			const now = dayOfWhen(when);
			const fields = [
				textField('title', entry.title, typed),
				...(now ? [dayField('date', was || null, now)] : [])
			];
			const title = typed.trim();
			if (!title) return result(kind, fields, { ...base, blocked: 'empty' });
			if (title === entry.title && now === was)
				return result(kind, fields, { ...base, blocked: 'onRecord' });
			return result(kind, fields, {
				...base,
				command: planEdit(ref, entry, title, when)
			});
		}
		case 'planBook': {
			const day = (picks.day ?? proposal.day) || '';
			const was = dayOfWhen(content.when);
			const fields = [named('title'), ...(day ? [dayField('date', was || null, day)] : [])];
			const book: PersonCommand = { type: 'plan.book', payload: { ...ref, planId: entry.id } };
			const moved = day && day !== was;
			if (content.booked && !moved) return result(kind, fields, { ...base, blocked: 'onRecord' });
			if (!moved) return result(kind, fields, { ...base, command: book });
			const edit = planEdit(ref, entry, entry.title, { kind: 'on_date', on: day });
			return result(kind, fields, {
				...base,
				command: edit,
				...(!content.booked && { then: book })
			});
		}
		case 'stockGive': {
			const said = picks.choice('stockOccasion') ?? proposal.occasion ?? 'now';
			const occasion: StockOccasion = STOCK_OCCASIONS.find((one) => one === said) ?? 'now';
			const fields: PersonField[] = [
				named('title'),
				{
					name: 'stockOccasion',
					before: null,
					after: occasion,
					edit: STOCK_OCCASIONS.map((value) => ({ value, label: null }))
				}
			];
			const blocked = !content.free
				? 'noneFree'
				: content.held
					? 'holdsOne'
					: occasion === 'birthday' && !content.born
						? 'noBirthday'
						: null;
			if (blocked) return result(kind, fields, { ...base, blocked });
			const command: PersonCommand = {
				type: 'stock.assign',
				payload: { stockItemId: entry.id, contactIds: [contactId], occasion, giver: null }
			};
			return result(kind, fields, { ...base, command });
		}
	}
}

function planEdit(
	ref: { contactId: string },
	entry: RecordEntry,
	title: string,
	when: When | null
): PersonCommand {
	const { note = null, url = null, visibility = 'shared', hidden } = entry.content ?? {};
	return {
		type: 'plan.edit',
		payload: {
			...ref,
			planId: entry.id,
			title,
			note,
			url,
			visibility,
			hiddenFromPerson: hidden,
			when: planWhenOf(when)
		}
	};
}
