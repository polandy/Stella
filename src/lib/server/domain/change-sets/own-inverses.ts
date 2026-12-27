import * as v from 'valibot';
import type { Command, CommandPayloads, CommandType } from '../../../commands/commands';
import { GENDERS } from '../../../people/gender';
import type { Viewer } from '../../access/visibility';
import type { Clock } from '../../clock';
import type { CommandActor, CommandHandlers } from '../commands/dispatch';
import type { ContactRepository } from '../contacts/contacts';
import type { NoteRepository } from '../notes/notes';
import { viewerOf } from './change-inverses';
import {
	circleBack,
	CircleChanges,
	isCircleChange,
	writeCircle,
	type CircleRowStore,
	type CircleStores
} from './circle-inverses';
import {
	alike,
	entryOf,
	momentBack,
	MomentChange,
	seesAll,
	type MomentRowStore,
	type MomentStores
} from './moment-inverses';

// What takes back an own moment or note, a description, a gender and the circle commands (docs/dev/02 §2.28.5).

export const OWN_TYPES = [
	'journal.edit',
	'journal.remove',
	'note.edit',
	'contact.describe',
	'contact.setGender',
	'circle.create',
	'circle.rename',
	'circle.setRole'
] as const satisfies readonly CommandType[];
export type OwnType = (typeof OWN_TYPES)[number];
type OwnCommand = Extract<Command, { type: OwnType }>;

export const isOwnCommand = (command: Command): command is OwnCommand =>
	OWN_TYPES.some((type) => type === command.type);

export interface OwnRowStore extends CircleRowStore, MomentRowStore {}

export interface OwnStores extends CircleStores, MomentStores {
	notes: Pick<
		NoteRepository,
		'listForContactVisibleTo' | 'listMentionedContactIds' | 'updateOwn' | 'replaceMentions'
	>;
	profiles: Pick<ContactRepository, 'updateProfile' | 'setGender'>;
	own: OwnRowStore;
}

interface OwnDeps {
	stores: OwnStores;
	handlers: CommandHandlers;
	clock: Clock;
}

const text = v.nullable(v.string());
const times = { createdAt: v.number(), updatedAt: v.number() };
const visibility = v.picklist(['shared', 'private']);
const mentions = v.array(v.string());
const Note = v.object({
	id: v.string(),
	contactId: v.string(),
	createdBy: v.string(),
	visibility,
	title: text,
	body: v.string(),
	isPinned: v.boolean(),
	...times,
	mentions
});
const Described = v.object({ description: text, updatedAt: v.number() });
const Gendered = v.object({ gender: v.nullable(v.picklist(GENDERS)), updatedAt: v.number() });

/** What a command replaced and what it left. */
export const OwnChangeSchema = v.variant('of', [
	MomentChange,
	v.object({ of: v.literal('note'), before: Note, after: Note }),
	v.object({ of: v.literal('description'), before: Described, after: Described }),
	v.object({ of: v.literal('gender'), before: Gendered, after: Gendered }),
	...CircleChanges
]);
export type OwnChange = v.InferOutput<typeof OwnChangeSchema>;

/** The change with the words it is known by and the person it is on; '' for a circle. */
interface Written {
	contactId: string;
	recordId: string;
	title: string;
	change: OwnChange;
}

function gone(recordId: string): never {
	throw new Error(`A change of ${recordId} wrote what its author cannot read`);
}

/** Generic, so that the handler and its payload are known to belong together. */
const apply = <T extends OwnType>(
	handlers: CommandHandlers,
	actor: CommandActor,
	{ type, payload }: { type: T; payload: CommandPayloads[T] }
) => handlers[type](actor, payload);

async function noteOf(stores: OwnStores, viewer: Viewer, contactId: string, id: string) {
	const all = await stores.notes.listForContactVisibleTo(viewer, contactId);
	const note = all.find((one) => one.id === id);
	if (!note) return null;
	const named = await stores.notes.listMentionedContactIds(id);
	return v.parse(Note, { ...note, mentions: named.toSorted() });
}

async function personOf(stores: OwnStores, viewer: Viewer, contactId: string) {
	return stores.contacts.findByIdVisibleTo(viewer, contactId);
}

/** Applies the command and answers what it replaced. */
export async function writeOwn(
	{ stores, handlers }: OwnDeps,
	actor: CommandActor,
	command: OwnCommand
): Promise<Written> {
	const viewer = viewerOf(actor);
	if (
		command.type === 'circle.create' ||
		command.type === 'circle.rename' ||
		command.type === 'circle.setRole'
	)
		return writeCircle({ stores, handlers }, actor, command);
	switch (command.type) {
		case 'journal.edit':
		case 'journal.remove': {
			const { contactId, entryId } = command.payload;
			const before = await entryOf(stores, viewer, contactId, entryId);
			const planIds = await stores.own.momentPlanIds(entryId);
			// A moment not there is refused by the handler, with its reason.
			await apply(handlers, actor, command);
			const after = await entryOf(stores, viewer, contactId, entryId);
			if (!before) gone(entryId);
			const change = { of: 'moment' as const, before, after, planIds };
			return { contactId, recordId: entryId, title: (after ?? before).body, change };
		}
		case 'note.edit': {
			const { contactId, noteId } = command.payload;
			const before = await noteOf(stores, viewer, contactId, noteId);
			await apply(handlers, actor, command);
			const after = await noteOf(stores, viewer, contactId, noteId);
			if (!before || !after) gone(noteId);
			const change = { of: 'note' as const, before, after };
			return { contactId, recordId: noteId, title: after.body, change };
		}
		case 'contact.describe':
		case 'contact.setGender': {
			const { contactId } = command.payload;
			const before = await personOf(stores, viewer, contactId);
			await apply(handlers, actor, command);
			const after = await personOf(stores, viewer, contactId);
			if (!before || !after) gone(contactId);
			const change: OwnChange =
				command.type === 'contact.describe'
					? {
							of: 'description',
							before: v.parse(Described, before),
							after: v.parse(Described, after)
						}
					: { of: 'gender', before: v.parse(Gendered, before), after: v.parse(Gendered, after) };
			return { contactId, recordId: contactId, title: after.displayName, change };
		}
	}
}

/** Puts it back; false, with nothing written, when it says something else since or is out of sight. */
export async function ownBack(
	{ stores, clock }: OwnDeps,
	actor: CommandActor,
	contactId: string,
	change: OwnChange
): Promise<boolean> {
	const viewer = viewerOf(actor);
	if (contactId && !(await personOf(stores, viewer, contactId))) return false;
	if (isCircleChange(change)) return circleBack(stores, viewer, contactId, change);
	switch (change.of) {
		case 'moment':
			return momentBack(stores, viewer, contactId, change);
		case 'note': {
			const { before, after } = change;
			if (!alike(await noteOf(stores, viewer, contactId, before.id), after)) return false;
			if (!(await seesAll(stores, viewer, before.mentions))) return false;
			const { id, title, body, visibility, updatedAt } = before;
			const note = { id, title, body, visibility, updatedAt };
			if (!(await stores.notes.updateOwn(viewer, note))) return false;
			await stores.notes.replaceMentions(id, before.mentions);
			return true;
		}
		case 'description':
		case 'gender': {
			const person = await personOf(stores, viewer, contactId);
			if (!person) return false;
			// As with a birth value: the old time only while nothing else changed the person since.
			const updatedAt =
				person.updatedAt === change.after.updatedAt ? change.before.updatedAt : clock.now();
			if (change.of === 'description') {
				if (person.description !== change.after.description) return false;
				const { description } = change.before;
				return stores.profiles.updateProfile(viewer, contactId, { description, updatedAt });
			}
			if (person.gender !== change.after.gender) return false;
			return stores.profiles.setGender(viewer, contactId, change.before.gender, updatedAt);
		}
	}
}
