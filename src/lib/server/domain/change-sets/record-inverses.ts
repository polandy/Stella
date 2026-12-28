import * as v from 'valibot';
import type { Command, CommandPayloads, CommandType } from '../../../commands/commands';
import { IMPORTANT_DATE_KINDS } from '../../../dates/kinds';
import { WhenSchema } from '../../../when/schema';
import type { Viewer } from '../../access/visibility';
import type { CommandActor, CommandHandlers } from '../commands/dispatch';
import type { ImportantDateRepository } from '../dates/important-dates';
import type { Gift, GiftRepository } from '../gifts/gifts';
import type { NoteRepository } from '../notes/notes';
import type { PlanRepository } from '../plans/plans';
import type { TodoRepository } from '../todos/todos';
import { viewerOf } from './change-inverses';

// What takes back a change to a record that was already there (docs/dev/02 §2.28.5): what it replaced comes back whole, with its id, author, times and visibility.

/** The commands of the assistant that mark a record done or remove it. */
export const RECORD_TYPES = [
	'gift.markBought',
	'gift.markGiven',
	'gift.remove',
	'todo.tick',
	'todo.remove',
	'plan.done',
	'plan.remove',
	'note.remove',
	'date.remove',
	'gift.assign',
	'gift.edit',
	'todo.edit',
	'plan.edit',
	'plan.book'
] as const satisfies readonly CommandType[];
export type RecordType = (typeof RECORD_TYPES)[number];
type RecordCommand = Extract<Command, { type: RecordType }>;

export const isRecordCommand = (command: Command): command is RecordCommand =>
	RECORD_TYPES.some((type) => type === command.type);

/** What a record is read, written and put back through. */
export interface RecordStores {
	gifts: Pick<GiftRepository, 'findVisibleTo' | 'insert' | 'update'>;
	todos: Pick<TodoRepository, 'findVisibleTo' | 'insert' | 'update'>;
	plans: Pick<PlanRepository, 'findVisibleTo' | 'insert' | 'update'>;
	notes: Pick<NoteRepository, 'listForContactVisibleTo' | 'insert' | 'replaceMentions'> &
		Pick<NoteRepository, 'listMentionedContactIds'>;
	dates: Pick<ImportantDateRepository, 'listForContactVisibleTo' | 'insert'>;
}

interface RecordDeps {
	stores: RecordStores;
	handlers: CommandHandlers;
}

const text = v.nullable(v.string());
const times = { createdAt: v.number(), updatedAt: v.number() };
const visibility = v.picklist(['shared', 'private']);
const base = { id: v.string(), contactId: v.string(), createdBy: v.string(), visibility };
const done = { doneAt: v.nullable(v.number()), doneOn: text, doneBy: text };

const GiftSchema = v.object({
	...base,
	hiddenFromRecipient: v.boolean(),
	state: v.picklist(['idea', 'bought', 'given', 'received']),
	title: v.string(),
	note: text,
	url: text,
	givenOn: text,
	occasion: text,
	when: v.nullable(WhenSchema),
	whenCheckedOn: text,
	groupId: text,
	storedAt: text,
	value: v.nullable(v.number()),
	stockItemId: text,
	giverContactId: text,
	giverIsHousehold: v.boolean(),
	giverLeftName: text,
	coGivers: v.array(v.object({ contactId: text, leftName: text })),
	...times
});
const TodoSchema = v.object({
	...base,
	title: v.string(),
	dueOn: text,
	...done,
	...times
});
const PlanSchema = v.object({
	...base,
	hiddenFromPerson: v.boolean(),
	title: v.string(),
	note: text,
	url: text,
	when: v.nullable(WhenSchema),
	bookedAt: v.nullable(v.number()),
	bookedBy: text,
	...done,
	momentId: text,
	...times
});
const NoteSchema = v.object({
	...base,
	title: text,
	body: v.string(),
	isPinned: v.boolean(),
	...times
});
const DateSchema = v.object({
	id: v.string(),
	contactId: v.string(),
	kind: v.picklist(IMPORTANT_DATE_KINDS),
	label: text,
	date: v.string(),
	recursYearly: v.boolean(),
	remind: v.boolean(),
	...times
});

/** What a command replaced and what it left; `after` is null when the record was removed. */
export const RecordChangeSchema = v.variant('of', [
	v.object({ of: v.literal('gift'), before: GiftSchema, after: v.nullable(GiftSchema) }),
	v.object({ of: v.literal('todo'), before: TodoSchema, after: v.nullable(TodoSchema) }),
	v.object({ of: v.literal('plan'), before: PlanSchema, after: v.nullable(PlanSchema) }),
	v.object({
		of: v.literal('note'),
		before: NoteSchema,
		after: v.nullable(NoteSchema),
		mentions: v.array(v.string())
	}),
	v.object({ of: v.literal('date'), before: DateSchema, after: v.nullable(DateSchema) })
]);
export type RecordChange = v.InferOutput<typeof RecordChangeSchema>;

const ofType = {
	'gift.markBought': 'gift',
	'gift.markGiven': 'gift',
	'gift.remove': 'gift',
	'todo.tick': 'todo',
	'todo.remove': 'todo',
	'plan.done': 'plan',
	'plan.remove': 'plan',
	'note.remove': 'note',
	'date.remove': 'date',
	'gift.assign': 'gift',
	'gift.edit': 'gift',
	'todo.edit': 'todo',
	'plan.edit': 'plan',
	'plan.book': 'plan'
} as const satisfies Record<RecordType, RecordChange['of']>;

const idOf = (command: RecordCommand): string => {
	switch (command.type) {
		case 'gift.markBought':
		case 'gift.markGiven':
		case 'gift.remove':
		case 'gift.assign':
		case 'gift.edit':
			return command.payload.giftId;
		case 'todo.tick':
		case 'todo.remove':
		case 'todo.edit':
			return command.payload.todoId;
		case 'plan.done':
		case 'plan.remove':
		case 'plan.edit':
		case 'plan.book':
			return command.payload.planId;
		case 'note.remove':
			return command.payload.noteId;
		case 'date.remove':
			return command.payload.dateId;
	}
};

/** The record as the viewer reads it, in the shape that is kept; null when it is not there. */
async function read(
	stores: RecordStores,
	viewer: Viewer,
	of: RecordChange['of'],
	contactId: string,
	id: string
) {
	switch (of) {
		case 'gift': {
			const gift = await stores.gifts.findVisibleTo(viewer, contactId, id);
			return gift ? v.parse(GiftSchema, gift) : null;
		}
		case 'todo': {
			const todo = await stores.todos.findVisibleTo(viewer, contactId, id);
			return todo ? v.parse(TodoSchema, todo) : null;
		}
		case 'plan': {
			const plan = await stores.plans.findVisibleTo(viewer, contactId, id);
			return plan ? v.parse(PlanSchema, plan) : null;
		}
		case 'note': {
			const note = (await stores.notes.listForContactVisibleTo(viewer, contactId)).find(
				(one) => one.id === id
			);
			return note ? v.parse(NoteSchema, note) : null;
		}
		case 'date': {
			const date = (await stores.dates.listForContactVisibleTo(viewer, contactId)).find(
				(one) => one.id === id
			);
			return date ? v.parse(DateSchema, date) : null;
		}
	}
}

/** What the record says, as the preview named it. */
const titleOf = (record: NonNullable<Awaited<ReturnType<typeof read>>>): string =>
	'body' in record ? record.body : 'kind' in record ? (record.label ?? record.date) : record.title;

/** Generic, so that the handler and its payload are known to belong together. */
const apply = <T extends RecordType>(
	handlers: CommandHandlers,
	actor: CommandActor,
	{ type, payload }: { type: T; payload: CommandPayloads[T] }
) => handlers[type](actor, payload);

function gone(contactId: string): never {
	throw new Error(`A change of ${contactId} wrote what its author cannot read`);
}

/** Applies the command and answers what it replaced and the words it is known by. */
export async function writeRecord(
	{ stores, handlers }: RecordDeps,
	actor: CommandActor,
	command: RecordCommand
): Promise<{ recordId: string; title: string; change: RecordChange }> {
	const viewer = viewerOf(actor);
	const { contactId } = command.payload;
	const recordId = idOf(command);
	const of = ofType[command.type];
	const before = await read(stores, viewer, of, contactId, recordId);
	if (!before) gone(contactId);
	const mentions = of === 'note' ? await stores.notes.listMentionedContactIds(recordId) : [];
	await apply(handlers, actor, command);
	const after = await read(stores, viewer, of, contactId, recordId);
	const title = titleOf(before);
	return {
		recordId,
		title,
		change: v.parse(RecordChangeSchema, { of, before, after, mentions })
	};
}

const asKept = (record: unknown) => JSON.stringify(record);

/** Puts a changed or removed record back; false, with nothing written, when it says something else since. */
export async function recordBack(
	{ stores }: RecordDeps,
	actor: CommandActor,
	contactId: string,
	change: RecordChange
): Promise<boolean> {
	const viewer = viewerOf(actor);
	const now = await read(stores, viewer, change.of, contactId, change.before.id);
	if (asKept(now) !== asKept(change.after)) return false;
	switch (change.of) {
		case 'gift': {
			const gift: Gift = {
				...change.before,
				giverName: null,
				coGivers: change.before.coGivers.map((one) => ({ ...one, name: null }))
			};
			await (now ? stores.gifts.update(actor.householdId, gift) : stores.gifts.insert(gift));
			return true;
		}
		case 'todo':
			await (now ? stores.todos.update(change.before) : stores.todos.insert(change.before));
			return true;
		case 'plan':
			await (now ? stores.plans.update(change.before) : stores.plans.insert(change.before));
			return true;
		case 'note':
			await stores.notes.insert(change.before);
			await stores.notes.replaceMentions(change.before.id, change.mentions);
			return true;
		case 'date': {
			// A birthday row kept from before ADR-152 cannot come back.
			const { kind } = change.before;
			if (kind === 'birthday') return false;
			await stores.dates.insert({ ...change.before, kind });
			return true;
		}
	}
}
