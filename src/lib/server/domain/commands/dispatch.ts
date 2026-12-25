import type { Locale } from '../../../i18n/locales';
import type { Command, CommandPayloads, CommandType } from '../../../commands/commands';
import { TranslatableError } from '../../../i18n/translatable';
import { phrase, type Phrase } from '../../../i18n/phrase';
import type { Clock } from '../../clock';
import type { CapturedMoment } from '../moments/moments';
import type { SkippedRecipient } from '../gifts/gift-groups';
import type { Visibility } from '../../access/visibility';
import { PartiallyAppliedError } from './partially-applied';

// Every change arrives as a command applied here once, however often it arrives (docs/dev/04 §4.11.2, ADR-075): the id is claimed first and the result kept, the tables staying the truth (a receipt is never replayed); access is checked in the handler's reads, not here.

export interface CommandActor {
	userId: string;
	householdId: string;
	/** The member's language: names a command writes take its quote marks (docs/dev/02 §2.2). */
	locale: Locale;
	/** An admin may remove a shared note of another; the assistant's change sets never are (docs/dev/02 §2.5). */
	isAdmin?: boolean;
}

export interface CommandResults {
	/** What a later photo needs to find its entry, too (`photos.ts`). */
	'moment.capture': CapturedMoment & { visibility: Visibility };
	/** The stored photo's id. */
	'moment.photo': string;
	/** Shaped like a moment's, so a photo following it lands the same way. */
	'journal.write': { entryId: string; anchorContactId: string; visibility: Visibility };
	'field.add': { fieldId: string };
	'date.add': { dateId: string };
	'contact.birthEstimate': { contactId: string };
	'contact.editName': { contactId: string };
	'contact.setJob': { contactId: string };
	'contact.setDeath': { contactId: string };
	'field.edit': { fieldId: string };
	'field.remove': { fieldId: string };
	'note.remove': { noteId: string };
	'date.remove': { dateId: string };
	/** `changedFor`: how many people the member sees whose address this changed. */
	'home.changeLine': { homeId: string; changedFor: number };
	/** Where the photos following it go. */
	'gallery.add': { contactId: string; visibility: Visibility };
	/** The stored photo's id. */
	'gallery.photo': string;
	/** Where the photos following it go, with the role as the circle spells it. */
	'circleGallery.add': { circleId: string; role: string | null; visibility: Visibility };
	/** The stored photo's id. */
	'circleGallery.photo': string;
	'note.add': { noteId: string };
	'interaction.log': { interactionId: string };
	'gift.add': { giftId: string };
	'gift.edit': { giftId: string };
	'gift.markGiven': { giftId: string };
	'gift.markBought': { giftId: string };
	'gift.assign': { giftId: string };
	'gift.move': { giftId: string };
	'gift.answerWhen': { giftId: string };
	'gift.remove': { giftId: string };
	/** Who got an idea, and who was left out and why (§2.25.11). */
	'giftGroup.add': { groupId: string; giftIds: string[]; skipped: SkippedRecipient[] };
	'giftGroup.addRecipients': { groupId: string; giftIds: string[]; skipped: SkippedRecipient[] };
	/** `kept`: the people whose idea kept its own when, the new one no longer fitting them (D6). */
	'giftGroup.edit': { groupId: string; giftIds: string[]; kept: string[] };
	'giftGroup.markBought': { groupId: string; giftIds: string[] };
	'giftGroup.dissolve': { groupId: string; giftIds: string[] };
	'giftGroup.detach': { groupId: string; giftId: string };
	'giftGroup.removeOpen': { groupId: string; giftIds: string[] };
	'stock.add': { stockItemId: string };
	'stock.edit': { stockItemId: string };
	'stock.remove': { stockItemId: string };
	'stock.assign': { giftIds: string[] };
	'todo.add': { todoId: string };
	'todo.tick': { todoId: string };
	'todo.edit': { todoId: string };
	'todo.untick': { todoId: string };
	'todo.remove': { todoId: string };
	'plan.add': { planId: string };
	'plan.book': { planId: string };
	'plan.done': { planId: string };
	'plan.edit': { planId: string };
	'plan.unbook': { planId: string };
	'plan.reopen': { planId: string };
	'plan.answerWhen': { planId: string };
	/** The new idea noted from the done one. */
	'plan.again': { planId: string };
	'plan.remove': { planId: string };
	'tag.assign': { tagId: string };
	'circle.join': { circleId: string };
	'relationship.add': { relationshipId: string };
	/** One id per picked person, in the order they were picked. */
	'relationship.addMany': { relationshipIds: string[] };
	'relationship.edit': { relationshipId: string };
	'relationship.remove': { relationshipId: string };
	'circle.leave': { circleId: string };
	'tag.remove': { tagId: string };
	'contact.add': { contactId: string };
}

export type CommandHandlers = {
	[T in CommandType]: (
		actor: CommandActor,
		payload: CommandPayloads[T]
	) => Promise<CommandResults[T]>;
};

/** A claimed or applied command id. */
export interface CommandReceipt {
	id: string;
	memberId: string;
	householdId: string;
	type: CommandType;
	/** `pending` while a run holds the claim, `applied` once its result is kept. */
	status: 'pending' | 'applied';
	/** The handler's result, once applied. */
	result: unknown;
	claimedAt: number;
}

/** How long a receipt is kept: a device offline longer than this may resend a command, and it is then applied again. */
export const RECEIPT_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;

/** The receipt book. Receipts hold ids, not content, and are pruned after `RECEIPT_RETENTION_MS`. */
export interface CommandReceiptRepository {
	/** The receipt for `id`, or null. */
	find(id: string): Promise<CommandReceipt | null>;
	/** Claim `receipt.id`: null when the claim is now ours, else the receipt already there. */
	claim(receipt: Omit<CommandReceipt, 'status' | 'result'>): Promise<CommandReceipt | null>;
	/** Take over a pending claim, only if it is still the one claimed at `claimedAt`. */
	reclaim(id: string, claimedAt: number, at: number): Promise<boolean>;
	complete(id: string, result: unknown, at: number): Promise<void>;
	/** Give a claim up, so the same id can be sent again. */
	release(id: string): Promise<void>;
	/** Delete every receipt claimed before `cutoff`; how many went. */
	pruneBefore(cutoff: number): Promise<number>;
}

export interface CommandDeps {
	receipts: CommandReceiptRepository;
	clock: Clock;
	handlers: CommandHandlers;
}

/** What became of a command of type `T`. */
export type CommandOutcome<T extends CommandType = CommandType> =
	| {
			status: 'applied';
			result: CommandResults[T];
			/** True when this was a resend of a command applied earlier. */
			repeated: boolean;
	  }
	/** The member can act on this: the claim is released, so the command can be resent corrected; `error` is the handler's own refusal, so an edge reads what it carries rather than parse the sentence; absent when the dispatcher refused. */
	| { status: 'refused'; reason: Phrase; error?: TranslatableError }
	/** Another run is applying this very command right now; ask again later. */
	| { status: 'busy' };

/** A failure that is ours, not the member's (only a `TranslatableError` is a refusal), named by the command it broke so the logging edge says what the member was doing; the original is the `cause`. */
export class CommandFailedError extends Error {
	readonly commandType: CommandType;
	readonly commandId: string;

	constructor(command: Pick<Command, 'id' | 'type'>, cause: unknown) {
		super(`Command ${command.id} (${command.type}) failed`, { cause });
		this.name = 'CommandFailedError';
		this.commandType = command.type;
		this.commandId = command.id;
	}
}

/** How long a claim may stay pending before it is presumed abandoned; far longer than any handler takes, so a run cut short is a crash, not a slow request. */
export const CLAIM_STALE_AFTER_MS = 60_000;

/** Applies `command` for `actor`, once: a refusal the member can act on is an answer, never a throw; anything else is thrown as a `CommandFailedError`, which a caller does not catch. */
export async function dispatchCommand<C extends Command>(
	deps: CommandDeps,
	actor: CommandActor,
	command: C
): Promise<CommandOutcome<C['type']>> {
	const at = deps.clock.now();
	const existing = await deps.receipts.claim({
		id: command.id,
		memberId: actor.userId,
		householdId: actor.householdId,
		type: command.type,
		claimedAt: at
	});

	if (existing) {
		// An id is one member's one command. Anything else reusing it is not a resend.
		if (existing.memberId !== actor.userId || existing.type !== command.type) {
			return { status: 'refused', reason: phrase('errors.command.idTaken') };
		}
		if (existing.status === 'applied') {
			return {
				status: 'applied',
				result: existing.result as CommandResults[C['type']],
				repeated: true
			};
		}
		// Pending: another run is inside the handler, or one died there; a visible duplicate can be removed, a lost moment cannot.
		const abandoned = at - existing.claimedAt > CLAIM_STALE_AFTER_MS;
		if (!abandoned || !(await deps.receipts.reclaim(command.id, existing.claimedAt, at))) {
			return { status: 'busy' };
		}
	}

	let result: CommandResults[C['type']];
	try {
		result = (await apply(deps.handlers, actor, command)) as CommandResults[C['type']];
	} catch (err) {
		// Part of it is in the tables, so the id stays claimed: a release would let a resend do it twice.
		if (err instanceof PartiallyAppliedError) throw new CommandFailedError(command, err.cause);
		await deps.receipts.release(command.id);
		if (err instanceof TranslatableError)
			return { status: 'refused', reason: err.phrase, error: err };
		throw new CommandFailedError(command, err);
	}
	try {
		await deps.receipts.complete(command.id, result, deps.clock.now());
	} catch (err) {
		// The change is made: the claim stays pending, so a resend is busy until it is stale.
		throw new CommandFailedError(command, err);
	}
	return { status: 'applied', result, repeated: false };
}

function apply(
	handlers: CommandHandlers,
	actor: CommandActor,
	command: Command
): Promise<CommandResults[CommandType]> {
	switch (command.type) {
		case 'moment.capture':
			return handlers[command.type](actor, command.payload);
		case 'moment.photo':
			return handlers[command.type](actor, command.payload);
		case 'note.add':
			return handlers[command.type](actor, command.payload);
		case 'interaction.log':
			return handlers[command.type](actor, command.payload);
		case 'gift.add':
			return handlers[command.type](actor, command.payload);
		case 'gift.edit':
			return handlers[command.type](actor, command.payload);
		case 'gift.markGiven':
			return handlers[command.type](actor, command.payload);
		case 'gift.markBought':
			return handlers[command.type](actor, command.payload);
		case 'gift.assign':
			return handlers[command.type](actor, command.payload);
		case 'gift.move':
			return handlers[command.type](actor, command.payload);
		case 'gift.answerWhen':
			return handlers[command.type](actor, command.payload);
		case 'gift.remove':
			return handlers[command.type](actor, command.payload);
		case 'giftGroup.add':
			return handlers[command.type](actor, command.payload);
		case 'giftGroup.addRecipients':
			return handlers[command.type](actor, command.payload);
		case 'giftGroup.edit':
			return handlers[command.type](actor, command.payload);
		case 'giftGroup.markBought':
			return handlers[command.type](actor, command.payload);
		case 'giftGroup.dissolve':
			return handlers[command.type](actor, command.payload);
		case 'giftGroup.detach':
			return handlers[command.type](actor, command.payload);
		case 'giftGroup.removeOpen':
			return handlers[command.type](actor, command.payload);
		case 'stock.add':
			return handlers[command.type](actor, command.payload);
		case 'stock.edit':
			return handlers[command.type](actor, command.payload);
		case 'stock.remove':
			return handlers[command.type](actor, command.payload);
		case 'stock.assign':
			return handlers[command.type](actor, command.payload);
		case 'todo.add':
			return handlers[command.type](actor, command.payload);
		case 'todo.tick':
			return handlers[command.type](actor, command.payload);
		case 'todo.edit':
			return handlers[command.type](actor, command.payload);
		case 'todo.untick':
			return handlers[command.type](actor, command.payload);
		case 'todo.remove':
			return handlers[command.type](actor, command.payload);
		case 'plan.add':
			return handlers[command.type](actor, command.payload);
		case 'plan.book':
			return handlers[command.type](actor, command.payload);
		case 'plan.done':
			return handlers[command.type](actor, command.payload);
		case 'plan.edit':
			return handlers[command.type](actor, command.payload);
		case 'plan.unbook':
			return handlers[command.type](actor, command.payload);
		case 'plan.reopen':
			return handlers[command.type](actor, command.payload);
		case 'plan.answerWhen':
			return handlers[command.type](actor, command.payload);
		case 'plan.again':
			return handlers[command.type](actor, command.payload);
		case 'plan.remove':
			return handlers[command.type](actor, command.payload);
		case 'tag.assign':
			return handlers[command.type](actor, command.payload);
		case 'circle.join':
			return handlers[command.type](actor, command.payload);
		case 'relationship.add':
			return handlers[command.type](actor, command.payload);
		case 'relationship.addMany':
			return handlers[command.type](actor, command.payload);
		case 'contact.add':
			return handlers[command.type](actor, command.payload);
		case 'journal.write':
			return handlers[command.type](actor, command.payload);
		case 'field.add':
			return handlers[command.type](actor, command.payload);
		case 'date.add':
			return handlers[command.type](actor, command.payload);
		case 'contact.birthEstimate':
			return handlers[command.type](actor, command.payload);
		case 'contact.editName':
			return handlers[command.type](actor, command.payload);
		case 'contact.setJob':
			return handlers[command.type](actor, command.payload);
		case 'contact.setDeath':
			return handlers[command.type](actor, command.payload);
		case 'field.edit':
			return handlers[command.type](actor, command.payload);
		case 'field.remove':
			return handlers[command.type](actor, command.payload);
		case 'note.remove':
			return handlers[command.type](actor, command.payload);
		case 'date.remove':
			return handlers[command.type](actor, command.payload);
		case 'home.changeLine':
			return handlers[command.type](actor, command.payload);
		case 'relationship.edit':
			return handlers[command.type](actor, command.payload);
		case 'relationship.remove':
			return handlers[command.type](actor, command.payload);
		case 'circle.leave':
			return handlers[command.type](actor, command.payload);
		case 'tag.remove':
			return handlers[command.type](actor, command.payload);
		case 'gallery.add':
			return handlers[command.type](actor, command.payload);
		case 'gallery.photo':
			return handlers[command.type](actor, command.payload);
		case 'circleGallery.add':
			return handlers[command.type](actor, command.payload);
		case 'circleGallery.photo':
			return handlers[command.type](actor, command.payload);
	}
}
