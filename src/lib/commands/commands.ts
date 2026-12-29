// One vocabulary for the phone's outbox and the server's dispatcher, incl. which commands may wait offline (docs/dev/04 §4.11.2); only payload types imported, so the browser skips Valibot.

import type * as v from 'valibot';
import type { COMMAND_PAYLOAD_SCHEMAS, MomentNewPersonSchema } from './payloads';

/** What a command does to the household's data. Only an addition may wait on a device. */
export type CommandKind = 'add' | 'change' | 'remove';

/** Every command, and its kind. */
const KINDS = {
	'moment.capture': 'add',
	'moment.photo': 'add',
	'note.add': 'add',
	'interaction.log': 'add',
	'gift.add': 'add',
	'giftGroup.add': 'add',
	// Somebody may have seen the gift already, so these wait for Stella rather than the device.
	'gift.edit': 'change',
	'gift.markGiven': 'change',
	'gift.markBought': 'change',
	'gift.assign': 'change',
	'gift.move': 'change',
	'gift.answerWhen': 'change',
	'gift.remove': 'remove',
	'giftGroup.addRecipients': 'change',
	'giftGroup.edit': 'change',
	'giftGroup.assignGiver': 'change',
	'giftGroup.markBought': 'change',
	'giftGroup.dissolve': 'change',
	'giftGroup.detach': 'change',
	'giftGroup.removeOpen': 'remove',
	// Bought ahead, noted where it is put away (docs/dev/02 §2.25.17); a rewrite or a removal may touch what another member assigned, so it waits for Stella.
	'stock.add': 'add',
	'stock.edit': 'change',
	'stock.remove': 'remove',
	// Someone may have taken the last piece meanwhile, so it needs Stella (§2.25.17).
	'stock.assign': 'change',
	// The picture follows an add or a `stock.pictureFor`; only an add may wait on a device.
	'stock.pictureFor': 'change',
	'stock.photo': 'add',
	'stock.photoRemove': 'remove',
	'todo.add': 'add',
	// A tick only moves towards done and a replay changes nothing, so it may wait like an addition (docs/dev/02 §2.26); rewriting, reopening and removing may not.
	'todo.tick': 'add',
	'todo.edit': 'change',
	'todo.untick': 'change',
	'todo.remove': 'remove',
	'plan.add': 'add',
	// Booking and ticking only move forward and a replay changes nothing, so they may wait (docs/dev/02 §2.27); rewriting, undoing and removing may not.
	'plan.book': 'add',
	'plan.done': 'add',
	'plan.edit': 'change',
	'plan.unbook': 'change',
	'plan.reopen': 'change',
	'plan.answerWhen': 'change',
	// Noting a done idea again makes a new one, so a replay would make a second.
	'plan.again': 'change',
	'plan.remove': 'remove',
	'tag.assign': 'add',
	'circle.join': 'add',
	'relationship.add': 'add',
	'relationship.addMany': 'add',
	'contact.add': 'add',
	'journal.write': 'add',
	'field.add': 'add',
	'date.add': 'add',
	// Only where no whole day is on record and a replay changes nothing, so it may wait; removing an estimate is the dates editor's undoable removal.
	'contact.birthEstimate': 'add',
	// Replaces what another member may have seen; it waits only with `was`, see `mayWait` (ADR-152).
	'contact.setBirthday': 'change',
	// Each replaces or removes what another member may have seen, so it waits for Stella (docs/dev/02 §2.28.5).
	'contact.editName': 'change',
	'contact.setJob': 'change',
	'contact.setDeath': 'change',
	'contact.archive': 'change',
	'contact.restore': 'change',
	// Neither can be taken back, so no change set holds one (docs/dev/02 §2.28.15).
	'contact.remove': 'remove',
	'contact.merge': 'remove',
	'field.edit': 'change',
	'field.remove': 'remove',
	'note.remove': 'remove',
	// Each replaces what another member may have seen, so it waits for Stella (docs/dev/02 §2.28.5).
	'journal.edit': 'change',
	'journal.remove': 'remove',
	'note.edit': 'change',
	'contact.describe': 'change',
	'contact.setGender': 'change',
	// A replay would make a second circle, so it waits for Stella.
	'circle.create': 'change',
	'circle.rename': 'change',
	'circle.setRole': 'change',
	'date.remove': 'remove',
	'home.changeLine': 'change',
	'relationship.edit': 'change',
	'relationship.remove': 'remove',
	'circle.leave': 'remove',
	'tag.remove': 'remove',
	'gallery.add': 'add',
	'gallery.photo': 'add',
	'circleGallery.add': 'add',
	'circleGallery.photo': 'add'
} as const satisfies Record<string, CommandKind>;

/** One of the commands Stella knows. */
export type CommandType = keyof typeof KINDS;

/** Every command type, for iterating the vocabulary. */
export const COMMAND_TYPES = Object.keys(KINDS) as CommandType[];

/** A person named for the first time in a moment (`MomentNewPersonSchema`). */
export type MomentNewPerson = v.InferOutput<typeof MomentNewPersonSchema>;

/** The id a moment's body mentions a person by until Stella has created them. */
export function newPersonMentionId(key: string): string {
	return `new:${key}`;
}

/** The only commands with bytes, so multipart rather than JSON; not read off its schema, as the wire may send null (`PhotoWireSchema`). */
export interface PhotoPayload {
	parentId: string;
	image: Uint8Array;
	thumb: Uint8Array;
	/** A large circle photo's 1600 px view beside its full picture (docs/dev/02 §2.4.2). */
	view?: Uint8Array;
	width: number;
	height: number;
	/** When it was taken, as its EXIF said (`../image/taken-at`); absent when it said nothing. */
	takenAt?: string;
}

/** The commands that carry a photo's bytes, and so travel on their own as multipart. */
export const PHOTO_COMMAND_TYPES = [
	'moment.photo',
	'gallery.photo',
	'circleGallery.photo',
	'stock.photo'
] as const satisfies readonly CommandType[];

/** A command that carries a photo's bytes. */
export type PhotoCommandType = (typeof PHOTO_COMMAND_TYPES)[number];

/** Whether `type` carries a photo's bytes. */
export function isPhotoCommandType(type: CommandType): type is PhotoCommandType {
	return (PHOTO_COMMAND_TYPES as readonly CommandType[]).includes(type);
}

/** What its schema in `payloads.ts` reads, so type and check cannot drift. */
export type CommandPayloads = {
	[T in CommandType]: T extends PhotoCommandType
		? PhotoPayload
		: v.InferOutput<(typeof COMMAND_PAYLOAD_SCHEMAS)[T]>;
};

/** A moment as the composer hands it over (docs/dev/02 §2.22.1). */
export type MomentCapturePayload = CommandPayloads['moment.capture'];

/** One type of link to several people at once (docs/dev/02 §2.4, ADR-118). */
export type RelationshipAddManyPayload = CommandPayloads['relationship.addMany'];

/** A new person, as the *Add person* form hands them over (docs/dev/02 §2.2). */
export type ContactAddPayload = CommandPayloads['contact.add'];

/** One intent from one member. */
export type Command = {
	[T in CommandType]: {
		/** Made where the command was issued, so a resend is recognisably the same command. */
		id: string;
		type: T;
		payload: CommandPayloads[T];
		/** When the member did it (epoch ms), not when it arrived. */
		issuedAt: number;
	};
}[CommandType];

/** A command before the device stamps the time it was issued (`issueCommand`). */
export type CommandDraft = { [C in Command as C['type']]: Omit<C, 'issuedAt'> }[CommandType];

/** A command that travels in a JSON batch — every one but a photo. */
export type JsonCommand = Exclude<Command, { type: PhotoCommandType }>;

/** Whether `value` names a command Stella knows. */
export function isCommandType(value: unknown): value is CommandType {
	return typeof value === 'string' && Object.hasOwn(KINDS, value);
}

/** The kind of change `type` makes. */
export function kindOf(type: CommandType): CommandKind {
	return KINDS[type];
}

/** Only additions: nothing anyone else has seen changes offline, so a queued command never meets a conflict. */
export function isQueueable(type: CommandType): boolean {
	return kindOf(type) === 'add';
}

/** Whether `command` may wait on a device: an addition, or a birthday that names the one it was typed over, which Stella refuses once that changed (docs/dev/02 §2.13.2). */
export function mayWait(
	command: { [T in CommandType]: { type: T; payload: CommandPayloads[T] } }[CommandType]
): boolean {
	if (command.type === 'contact.setBirthday') return command.payload.was !== undefined;
	return isQueueable(command.type);
}

/** Raised only together with a migration in `#lib/pwa/outbox-schema.ts` and a fixture of the queue it replaces. */
export const COMMAND_SCHEMA_VERSION = 1;

/** The most commands one request to `POST /api/commands` may carry. */
export const MAX_COMMAND_BATCH = 50;

/**
 * What `POST /api/commands` answers for each command it was sent, in the order sent. The
 * outbox acts on the status alone: `applied` leaves the queue, `refused` becomes *Could not
 * send* with the reason (already in the member's language), and `busy` / `failed` stay queued
 * to be tried again — neither says anything about the command itself.
 */
/**
 * One person a refused batch names (`relationship.addMany`), with the reason in the member's
 * language — so the form marks that person's chip rather than only quoting the sentence.
 */
export interface RefusedTarget {
	targetId: string;
	reason: string;
}

export type CommandAnswer =
	| {
			id: string;
			status: 'applied';
			result: unknown;
			/** Applied before under this id: the first result is answered and the content sent this time was not looked at; absent on a first application. */
			repeated?: true;
	  }
	| { id: string; status: 'refused'; reason: string; refusals?: RefusedTarget[] }
	| { id: string; status: 'busy' }
	| { id: string; status: 'failed' };

/** What a photo kept with a command of `type` is sent as, or null when it cannot carry photos. */
export function photoCommandFor(type: JsonCommand['type']): PhotoCommandType | null {
	switch (type) {
		case 'moment.capture':
		case 'journal.write':
			return 'moment.photo';
		case 'gallery.add':
			return 'gallery.photo';
		case 'circleGallery.add':
			return 'circleGallery.photo';
		case 'stock.add':
		case 'stock.pictureFor':
			return 'stock.photo';
		default:
			return null;
	}
}
