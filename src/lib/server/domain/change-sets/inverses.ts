import * as v from 'valibot';
import type { Command, CommandPayloads, CommandType } from '../../../commands/commands';
import { IMPORTANT_DATE_KINDS } from '../../../dates/kinds';
import type { Viewer } from '../../access/visibility';
import type { Clock } from '../../clock';
import type { CommandActor, CommandHandlers, CommandResults } from '../commands/dispatch';
import { removeContactField } from '../contact-fields/contact-fields';
import type { Contact } from '../contacts/contacts';
import { removeImportantDate, type ImportantDateRepository } from '../dates/important-dates';
import type { NoteRepository } from '../notes/notes';
import { removeNote } from '../notes/remove-note';
import {
	CHANGE_TYPES,
	changeBack,
	ChangeSchema,
	Field,
	isChange,
	nullableText,
	Row,
	Times,
	viewerOf,
	writeChange,
	type ChangeStores,
	type ChangeType
} from './change-inverses';
import {
	isRecordCommand,
	RECORD_TYPES,
	RecordChangeSchema,
	recordBack,
	writeRecord,
	type RecordStores
} from './record-inverses';
import {
	isRelatedChange,
	mayCreateGroup,
	RELATED_CHANGES,
	RELATED_TYPES,
	relatedBack,
	writeRelated,
	type RelatedStores
} from './link-inverses';

// What takes each command of a change set back (docs/dev/02 §2.28.5): an added record is removed, what it replaced is inserted again as it was.

/** A person's birth columns, with the time they were written. */
export type BirthValue = Pick<Contact, 'birthDate' | 'birthDatePrecision' | 'updatedAt'>;

/** Puts a birth value back whole: `setBirthYear` writes every year as an estimate. */
export interface BirthValueStore {
	/** Writes nothing on a person the viewer does not see. */
	putBack(viewer: Viewer, contactId: string, value: BirthValue): Promise<void>;
}

/** What an inverse reads, removes and puts back through. */
export interface InverseStores extends ChangeStores, RecordStores {
	related: RelatedStores;
	notes: NoteRepository;
	dates: ImportantDateRepository;
	births: BirthValueStore;
}

/** What writing a command with its inverse, and taking it back, need. */
export interface InverseDeps {
	stores: InverseStores;
	/** Writes the command; a gift, a to-do and an outing are removed through theirs. */
	handlers: CommandHandlers;
	clock: Clock;
}

type RecordRef = { contactId: string; id: string };

interface Rule<T extends CommandType> {
	idOf(result: CommandResults[T]): string;
	/** The record as it stands for the viewer, with the words it is known by; null when it is not there. */
	find(
		stores: InverseStores,
		viewer: Viewer,
		ref: RecordRef
	): Promise<{ title: string; record: object } | null>;
	/** Absent for a value of the person itself, which is only put back. */
	remove?(deps: InverseDeps, actor: CommandActor, ref: RecordRef): Promise<unknown>;
}

const INVERTIBLE_TYPES = [
	'note.add',
	'gift.add',
	'todo.add',
	'date.add',
	'plan.add',
	'contact.birthEstimate',
	'field.add',
	...CHANGE_TYPES,
	...RELATED_TYPES,
	...RECORD_TYPES
] as const satisfies readonly CommandType[];
type InvertibleType = (typeof INVERTIBLE_TYPES)[number];

type AddType = Exclude<
	InvertibleType,
	ChangeType | (typeof RELATED_TYPES)[number] | (typeof RECORD_TYPES)[number]
>;

const RULES: { [T in AddType]: Rule<T> } = {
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
		idOf: (result) => result.dateId,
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
	}
};

const isAdd = (type: InvertibleType): type is AddType => Object.hasOwn(RULES, type);

type InvertibleCommand = Extract<Command, { type: InvertibleType }>;

/** Whether a change set can take `command` back. */
export const isInvertible = (command: Command): command is InvertibleCommand =>
	INVERTIBLE_TYPES.some((type) => type === command.type) && !mayCreateGroup(command);

const Birth = v.object({
	birthDate: nullableText,
	birthDatePrecision: v.picklist(['full', 'month_day', 'year', 'age']),
	updatedAt: v.number()
});
const InverseSchema = v.object({
	type: v.picklist(INVERTIBLE_TYPES),
	contactId: v.string(),
	recordId: v.string(),
	title: v.string(),
	/** The record as the set left it, as JSON text: anything else on undo is a change since. */
	written: v.string(),
	/** The rows it replaced, whole. */
	dates: v.array(
		v.object({
			...Row,
			...Times,
			kind: v.picklist(IMPORTANT_DATE_KINDS),
			date: v.string(),
			recursYearly: v.boolean(),
			remind: v.boolean()
		})
	),
	fields: v.array(Field),
	/** The person's birth value on both sides; null when the item left it alone. */
	birth: v.nullable(v.object({ before: Birth, after: Birth })),
	/** Set for a change of a value; a set stored before there were any has none. */
	change: v.optional(v.nullable(ChangeSchema), null),
	/** Set for a change to a link, a circle or a tag. */
	related: v.optional(v.nullable(v.variant('of', RELATED_CHANGES)), null),
	/** Set for a record marked done or removed. */
	record: v.optional(v.nullable(RecordChangeSchema), null)
});

/** What takes one item back, as `change_set.inverse` lists them. */
type Inverse = v.InferOutput<typeof InverseSchema>;

/** `change_set.inverse` read back; throws when it is not what `writeWithInverse` made. */
export const readInverses = (stored: unknown): Inverse[] => v.parse(v.array(InverseSchema), stored);

async function birthOf(stores: InverseStores, viewer: Viewer, contactId: string) {
	const contact = await stores.contacts.findByIdVisibleTo(viewer, contactId);
	if (!contact) return null;
	const { birthDate, birthDatePrecision, updatedAt } = contact;
	return { birthDate, birthDatePrecision, updatedAt };
}

/** Everything on the person a command of a set can replace. */
async function replaceable(stores: InverseStores, viewer: Viewer, contactId: string) {
	return {
		dates: await stores.dates.listForContactVisibleTo(viewer, contactId),
		fields: await stores.fields.listForContactVisibleTo(viewer, contactId),
		birth: await birthOf(stores, viewer, contactId)
	};
}

const goneFrom = <R extends { id: string }>(before: R[], after: R[]): R[] =>
	before.filter((row) => !after.some(({ id }) => id === row.id));

const sameBirth = (a: BirthValue | null, b: BirthValue | null): boolean =>
	a?.birthDate === b?.birthDate && a?.birthDatePrecision === b?.birthDatePrecision;

/** Applies `command` and answers what takes it back. */
export async function writeWithInverse(
	deps: InverseDeps,
	actor: CommandActor,
	command: InvertibleCommand
): Promise<Inverse> {
	const { type } = command;
	const { contactId } = command.payload;
	const bare = { type, contactId, written: '', dates: [], fields: [], birth: null };
	if (isRecordCommand(command)) {
		const { recordId, title, change } = await writeRecord(deps, actor, command);
		return { ...bare, recordId, title, change: null, related: null, record: change };
	}
	if (isRelatedChange(command)) {
		const { stores, handlers } = deps;
		const nameOf = async (id: string) =>
			(await stores.contacts.findByIdVisibleTo(viewerOf(actor), id))?.displayName;
		const { change, ...written } = await writeRelated(
			{ stores: stores.related, handlers },
			actor,
			command,
			nameOf
		);
		return { ...bare, ...written, change: null, related: change, record: null };
	}
	if (!isChange(command)) return addWithInverse(deps, actor, command);
	return { ...bare, ...(await writeChange(deps, actor, command)), related: null, record: null };
}

async function addWithInverse<T extends AddType>(
	deps: InverseDeps,
	actor: CommandActor,
	command: { type: T; payload: CommandPayloads[T] }
): Promise<Inverse> {
	const { type, payload } = command;
	const { contactId } = payload;
	const viewer = viewerOf(actor);
	const rule: Rule<T> = RULES[type];
	const before = await replaceable(deps.stores, viewer, contactId);
	const recordId = rule.idOf(await deps.handlers[type](actor, payload));
	const after = await replaceable(deps.stores, viewer, contactId);
	const found = await rule.find(deps.stores, viewer, { contactId, id: recordId });
	if (!found) throw new Error(`${type} wrote ${recordId}, which its author cannot read`);
	const birth = before.birth && after.birth && { before: before.birth, after: after.birth };
	const alone =
		sameBirth(before.birth, after.birth) && before.birth?.updatedAt === after.birth?.updatedAt;
	return {
		type,
		contactId,
		recordId,
		title: found.title,
		written: JSON.stringify(found.record),
		dates: goneFrom(before.dates, after.dates),
		fields: goneFrom(before.fields, after.fields),
		birth: alone ? null : birth,
		change: null,
		related: null,
		record: null
	};
}

/** Takes one item back; false, with nothing written, when what it wrote was changed or removed since. */
export async function takeBack(
	deps: InverseDeps,
	actor: CommandActor,
	inverse: Inverse
): Promise<boolean> {
	const { stores, clock } = deps;
	const { type, contactId, recordId, written, birth, change, related, record } = inverse;
	if (record) return recordBack(deps, actor, contactId, record);
	if (change) return changeBack(deps, actor, contactId, change);
	if (related)
		return relatedBack(
			{ stores: stores.related, handlers: deps.handlers },
			actor,
			contactId,
			related
		);
	if (!isAdd(type)) throw new Error(`A stored ${type} says nothing of what it changed`);
	const rule = RULES[type];
	const viewer = viewerOf(actor);
	const ref = { contactId, id: recordId };
	const found = await rule.find(stores, viewer, ref);
	if (!found || JSON.stringify(found.record) !== written) return false;
	const current = birth && (await birthOf(stores, viewer, contactId));
	if (birth && !sameBirth(current, birth.after)) return false;

	await rule.remove?.(deps, actor, ref);
	for (const date of inverse.dates) await stores.dates.insert(date);
	for (const field of inverse.fields) await stores.fields.insert(field);
	if (birth) {
		// The old time would hide the undo from a kept page once the person was changed otherwise.
		const untouched = current?.updatedAt === birth.after.updatedAt;
		const updatedAt = untouched ? birth.before.updatedAt : clock.now();
		await stores.births.putBack(viewer, contactId, { ...birth.before, updatedAt });
	}
	return true;
}
