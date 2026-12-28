import type { CommandType } from '../../../commands/commands';
import type { Viewer } from '../../access/visibility';
import type { CommandActor, CommandResults } from '../commands/dispatch';
import { removeContactField } from '../contact-fields/contact-fields';
import { removeImportantDate } from '../dates/important-dates';
import { removeNote } from '../notes/remove-note';
import { viewerOf, type ChangeType } from './change-inverses';
import type { InvertibleType } from './inverse-schema';
import type { InverseDeps, InverseStores } from './inverses';
import type { RELATED_TYPES } from './link-inverses';
import type { MADE_TYPES } from './made-inverses';
import type { OWN_TYPES } from './own-inverses';
import type { RECORD_TYPES } from './record-inverses';

// How a record a command added is found again and removed (docs/dev/02 §2.28.5).

export type RecordRef = { contactId: string; id: string };

export interface Rule<T extends CommandType> {
	idOf(result: CommandResults[T]): string;
	/** The record as it stands for the viewer, with the words it is known by; null when it is not there. */
	find(
		stores: InverseStores,
		viewer: Viewer,
		ref: RecordRef
	): Promise<{ title: string; record: object } | null>;
	/** Absent for a value of the person itself, which is only put back; false leaves the record. */
	remove?(deps: InverseDeps, actor: CommandActor, ref: RecordRef): Promise<unknown>;
}

export type AddType = Exclude<
	InvertibleType,
	| ChangeType
	| (typeof RELATED_TYPES)[number]
	| (typeof RECORD_TYPES)[number]
	| (typeof MADE_TYPES)[number]
	| (typeof OWN_TYPES)[number]
>;

function birthdayUnseen(): never {
	throw new Error('A birthday sent as date.add reached a date rule');
}

export const RULES: { [T in AddType]: Rule<T> } = {
	'note.add': {
		idOf: (result) => result.noteId,
		async find({ notes }, viewer, { contactId, id }) {
			const all = await notes.listForContactVisibleTo(viewer, contactId);
			const note = all.find((one) => one.id === id);
			return note ? { title: note.body, record: note } : null;
		},
		// The author's own note, so no admin right is needed.
		remove: ({ stores, clock }, actor, { id }) =>
			removeNote({ ...stores, clock }, { ...viewerOf(actor), isAdmin: false }, id)
	},
	'gift.add': {
		idOf: (result) => result.giftId,
		async find({ gifts }, viewer, { contactId, id }) {
			const gift = await gifts.findVisibleTo(viewer, contactId, id);
			if (!gift) return null;
			// The givers' names are read from their own records: a renamed giver changes no gift.
			const { giverName: _read, coGivers, ...own } = gift;
			const beside = coGivers.map(({ contactId, leftName }) => ({ contactId, leftName }));
			return { title: gift.title, record: { ...own, coGivers: beside } };
		},
		remove: ({ handlers }, actor, { contactId, id }) =>
			handlers['gift.remove'](actor, { contactId, giftId: id })
	},
	'todo.add': {
		idOf: (result) => result.todoId,
		async find({ todos }, viewer, { contactId, id }) {
			const todo = await todos.findVisibleTo(viewer, contactId, id);
			return todo && { title: todo.title, record: todo };
		},
		remove: ({ handlers }, actor, { contactId, id }) =>
			handlers['todo.remove'](actor, { contactId, todoId: id })
	},
	'plan.add': {
		idOf: (result) => result.planId,
		async find({ plans }, viewer, { contactId, id }) {
			const plan = await plans.findVisibleTo(viewer, contactId, id);
			return plan && { title: plan.title, record: plan };
		},
		remove: ({ handlers }, actor, { contactId, id }) =>
			handlers['plan.remove'](actor, { contactId, planId: id })
	},
	'date.add': {
		// A birthday never gets here: `writeWithInverse` sends it as `contact.setBirthday` (ADR-152).
		idOf: (result) => result.dateId ?? birthdayUnseen(),
		async find({ dates }, viewer, { contactId, id }) {
			const all = await dates.listForContactVisibleTo(viewer, contactId);
			const date = all.find((one) => one.id === id);
			return date ? { title: date.label ?? date.date, record: date } : null;
		},
		remove: ({ stores }, actor, { contactId, id }) =>
			removeImportantDate(stores, viewerOf(actor), { contactId, dateId: id })
	},
	'contact.birthEstimate': {
		idOf: (result) => result.contactId,
		async find({ contacts }, viewer, { id }) {
			const contact = await contacts.findByIdVisibleTo(viewer, id);
			if (!contact) return null;
			const { birthDate, birthDatePrecision } = contact;
			return { title: birthDate ?? '', record: { birthDate, birthDatePrecision } };
		}
	},
	'field.add': {
		idOf: (result) => result.fieldId,
		async find({ fields }, viewer, { contactId, id }) {
			const all = await fields.listForContactVisibleTo(viewer, contactId);
			const field = all.find((one) => one.id === id);
			return field ? { title: field.value, record: field } : null;
		},
		remove: ({ stores }, actor, { contactId, id }) =>
			removeContactField(stores, viewerOf(actor), { contactId, fieldId: id })
	},
	'contact.add': {
		idOf: (result) => result.contactId,
		async find({ contacts }, viewer, { id }) {
			const contact = await contacts.findByIdVisibleTo(viewer, id);
			if (!contact) return null;
			// Later items of the set, and taking them back, move the time of change.
			const { updatedAt: _written, ...record } = contact;
			return { title: contact.displayName, record };
		},
		remove: ({ stores }, actor, { id }) => stores.added.deleteUntouched(viewerOf(actor), id)
	}
};

export const isAdd = (type: InvertibleType): type is AddType => Object.hasOwn(RULES, type);
