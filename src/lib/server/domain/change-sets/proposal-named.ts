import type { ProposedChange } from '../../../assistant/writes';
import type { ProposalDeps } from './proposals';
import { isNew, type Context } from './proposal-records';

// The record a proposed change names, as the member may see it (docs/dev/02 §2.28.10).

async function recordsOf(deps: ProposalDeps, at: Context, personId: string) {
	const { reads } = deps.changeSets;
	if (isNew(personId)) return { gifts: [], plans: [], notes: [], dates: [] };
	const [gifts, plans, notes, dates] = await Promise.all([
		reads.gifts.listForContactVisibleTo(at.viewer, personId),
		reads.plans.listForContactVisibleTo(at.viewer, personId),
		reads.notes.listForContactVisibleTo(at.viewer, personId),
		reads.dates.listForContactVisibleTo(at.viewer, personId)
	]);
	return { gifts, plans, notes, dates };
}

/** The record a change names, which the member must see; null otherwise. */
export async function recordNamed(
	deps: ProposalDeps,
	at: Context,
	change: ProposedChange & { personId: string; recordId?: string | undefined }
): Promise<{ title: string; private: boolean } | null> {
	const { recordId, personId } = change;
	if (recordId === undefined) return null;
	const records = await recordsOf(deps, at, personId);
	const own = (one: { visibility: string }) => one.visibility === 'private';
	if (change.action === 'stock_give') {
		const found = await deps.changeSets.reads.stock.findVisibleTo(at.viewer, recordId);
		return found ? { title: found.item.title, private: own(found.item) } : null;
	}
	switch (change.action) {
		case 'gift_assign':
		case 'gift_change':
		case 'gift_given':
		case 'gift_bought':
		case 'gift_remove': {
			const gift = records.gifts.find(({ id }) => id === recordId);
			return gift ? { title: gift.title, private: own(gift) } : null;
		}
		case 'todo_change':
		case 'todo_done':
		case 'todo_remove': {
			if (isNew(personId)) return null;
			const todo = await deps.changeSets.reads.todos.findVisibleTo(at.viewer, personId, recordId);
			return todo ? { title: todo.title, private: own(todo) } : null;
		}
		case 'outing_change':
		case 'outing_book':
		case 'outing_done':
		case 'outing_remove': {
			const plan = records.plans.find(({ id }) => id === recordId);
			return plan ? { title: plan.title, private: own(plan) } : null;
		}
		case 'moment_change':
		case 'moment_remove': {
			const all = await deps.moments.journal.listForContactVisibleTo(at.viewer, personId);
			const moment = all.find(({ id }) => id === recordId);
			return moment ? { title: moment.body, private: own(moment) } : null;
		}
		case 'note_change':
		case 'note_remove': {
			const note = records.notes.find(({ id }) => id === recordId);
			return note ? { title: note.body, private: own(note) } : null;
		}
		case 'yearly_date_remove': {
			const date = records.dates.find(({ id }) => id === recordId);
			return date ? { title: date.label ?? date.kind, private: false } : null;
		}
		default:
			return null;
	}
}
