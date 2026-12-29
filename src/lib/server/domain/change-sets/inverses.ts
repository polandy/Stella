import type { Logger } from '../../log/logger';
import type { Command, CommandPayloads } from '../../../commands/commands';
export type { BirthValue, BirthValueStore } from './birth-values';
import type { Viewer } from '../../access/visibility';
import type { Clock } from '../../clock';
import type { MediaStore } from '../media/avatars';
import type { CommandActor, CommandHandlers } from '../commands/dispatch';
import type { AddedPersonStore } from '../contacts/remove-contact';
import type { ImportantDateRepository } from '../dates/important-dates';
import type { NoteRepository } from '../notes/notes';
import { asSetBirthday } from '../contacts/birthday';
import { birthOf, goneFrom, replaceable, sameBirth, type BirthValueStore } from './birth-values';
import { changeBack, isChange, viewerOf, writeChange, type ChangeStores } from './change-inverses';
import { isAdd, RULES, type AddType, type RecordRef, type Rule } from './add-rules';
import { isRecordCommand, recordBack, writeRecord, type RecordStores } from './record-inverses';
import {
	isRelatedChange,
	mayCreateGroup,
	relatedBack,
	writeRelated,
	type RelatedStores
} from './link-inverses';
import { isMadeCommand, madeBack, madeWithInverse, type MadeStores } from './made-inverses';
import { isOwnCommand, ownBack, writeOwn, type OwnStores } from './own-inverses';

import { INVERTIBLE_TYPES, type Inverse, type InvertibleType } from './inverse-schema';

export { readInverses, type Inverse } from './inverse-schema';

// What takes each command of a change set back (docs/dev/02 §2.28.5): an added record is removed, what it replaced is inserted again as it was.

/** What an inverse reads, removes and puts back through. */
export interface InverseStores
	extends
		ChangeStores,
		RecordStores,
		Omit<MadeStores, 'gifts'>,
		Omit<OwnStores, 'journal' | 'notes'> {
	journal: OwnStores['journal'];
	notes: NoteRepository;
	ids: ChangeStores['ids'];
	related: RelatedStores;
	dates: ImportantDateRepository;
	births: BirthValueStore;
	added: AddedPersonStore;
}

/** What writing a command with its inverse, and taking it back, need. */
export interface InverseDeps {
	stores: InverseStores;
	/** Writes the command; a gift, a to-do and an outing are removed through theirs. */
	handlers: CommandHandlers;
	/** Where the files no row or set names any more are deleted. */
	media: Pick<MediaStore, 'delete'>;
	log: Pick<Logger, 'error'>;
	clock: Clock;
}

type InvertibleCommand = Extract<Command, { type: InvertibleType }>;

/** Whether a change set can take `command` back; a member saying who they are is not taken back. */
export const isInvertible = (command: Command): command is InvertibleCommand =>
	INVERTIBLE_TYPES.some((type) => type === command.type) &&
	!mayCreateGroup(command) &&
	!(command.type === 'contact.add' && command.payload.isSelf);

/** Applies `command` and answers what takes it back. */
export async function writeWithInverse(
	deps: InverseDeps,
	actor: CommandActor,
	command: InvertibleCommand
): Promise<Inverse> {
	// An older proposal may still name a birthday as `date.add` (ADR-152).
	const birthday = command.type === 'date.add' ? asSetBirthday(command.payload) : null;
	if (birthday) {
		const { id, issuedAt } = command;
		return writeWithInverse(deps, actor, {
			id,
			issuedAt,
			type: 'contact.setBirthday',
			payload: birthday
		});
	}
	const { type } = command;
	if (type === 'contact.add') return addPersonWithInverse(deps, actor, command.payload);
	if (isMadeCommand(command))
		return madeWithInverse({ ...deps, ids: deps.stores.ids }, actor, command);
	if (isOwnCommand(command)) {
		const { change: own, ...written } = await writeOwn(deps, actor, command);
		const empty = { type, written: '', dates: [], fields: [], birth: null };
		return { ...empty, ...written, change: null, related: null, record: null, made: null, own };
	}
	const { contactId } = command.payload;
	const bare = { type, contactId, written: '', dates: [], fields: [], birth: null, own: null };
	if (isRecordCommand(command)) {
		const { recordId, title, change } = await writeRecord(deps, actor, command);
		return { ...bare, recordId, title, change: null, related: null, record: change, made: null };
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
		return { ...bare, ...written, change: null, related: change, record: null, made: null };
	}
	if (!isChange(command)) return addWithInverse(deps, actor, command);
	return {
		...bare,
		...(await writeChange(deps, actor, command)),
		related: null,
		record: null,
		made: null
	};
}

/** What takes an idea, a to-do or an outing just added by hand away again; null when its author cannot read it. */
export async function inverseOfAdded(
	stores: InverseStores,
	viewer: Viewer,
	type: 'gift.add' | 'todo.add' | 'plan.add',
	ref: RecordRef
): Promise<Inverse | null> {
	const found = await RULES[type].find(stores, viewer, ref);
	if (!found) return null;
	return {
		type,
		contactId: ref.contactId,
		recordId: ref.id,
		title: found.title,
		written: JSON.stringify(found.record),
		dates: [],
		fields: [],
		birth: null,
		change: null,
		related: null,
		record: null,
		made: null,
		own: null
	};
}

async function addPersonWithInverse(
	deps: InverseDeps,
	actor: CommandActor,
	payload: CommandPayloads['contact.add']
): Promise<Inverse> {
	const { contactId } = await deps.handlers['contact.add'](actor, payload);
	return inverseOfAddedPerson(deps.stores, viewerOf(actor), contactId);
}

/** What takes a person just added away again. */
export async function inverseOfAddedPerson(
	stores: InverseStores,
	viewer: Viewer,
	contactId: string
): Promise<Inverse> {
	const ref = { contactId, id: contactId };
	const found = await RULES['contact.add'].find(stores, viewer, ref);
	if (!found) throw new Error(`contact.add wrote ${contactId}, which its author cannot read`);
	return {
		type: 'contact.add',
		contactId,
		recordId: contactId,
		title: found.title,
		written: JSON.stringify(found.record),
		dates: [],
		fields: [],
		birth: null,
		change: null,
		related: null,
		record: null,
		made: null,
		own: null
	};
}

async function addWithInverse<T extends Exclude<AddType, 'contact.add'>>(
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
		record: null,
		made: null,
		own: null
	};
}

/** Takes one item back; false, with nothing written, when what it wrote was changed or removed since. */
export async function takeBack(
	deps: InverseDeps,
	actor: CommandActor,
	inverse: Inverse
): Promise<boolean> {
	const { stores, clock } = deps;
	const { type, contactId, recordId, written, birth, change, related, record, made, own } = inverse;
	if (own) return ownBack(deps, actor, contactId, own);
	if (made) {
		return madeBack({ ...deps, ids: stores.ids }, actor, contactId, recordId, made);
	}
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

	// A birthday row kept from before ADR-152 cannot come back.
	const dates = inverse.dates.flatMap(({ kind, ...date }) =>
		kind === 'birthday' ? [] : [{ ...date, kind }]
	);
	if (dates.length < inverse.dates.length) return false;
	if ((await rule.remove?.(deps, actor, ref)) === false) return false;
	for (const date of dates) await stores.dates.insert(date);
	for (const field of inverse.fields) await stores.fields.insert(field);
	if (birth) {
		// The old time would hide the undo from a kept page once the person was changed otherwise.
		const untouched = current?.updatedAt === birth.after.updatedAt;
		const updatedAt = untouched ? birth.before.updatedAt : clock.now();
		await stores.births.putBack(viewer, contactId, { ...birth.before, updatedAt });
	}
	return true;
}
