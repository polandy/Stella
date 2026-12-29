import * as v from 'valibot';
import { TranslatableError } from '../../../i18n/translatable';
import { phrase } from '../../../i18n/phrase';
import type { CommandPayloads } from '../../../commands/commands';
import type {
	CommandActor,
	CommandHandlers,
	CommandReceiptRepository,
	CommandResults
} from '../commands/dispatch';
import { removeInteraction, type InteractionDeps } from '../interactions/interactions';
import type { NoteDeps } from '../notes/notes';
import { removeNote } from '../notes/remove-note';
import { viewerOf } from './change-inverses';
import { undoChangeSet, type ChangeSetDeps } from './change-sets';

// An entry edited on the device after a send whose answer was lost names the version Stella has; that one is taken back and the new one written, both or neither (docs/dev/02 §2.18.2).

/** The version to replace says something else since, or nobody can tell any more what it wrote. */
export class EarlierVersionChangedError extends TranslatableError {
	constructor() {
		super(phrase('errors.command.earlierChanged'), 'EarlierVersionChangedError');
	}
}

export interface ReplaceDeps extends ChangeSetDeps {
	receipts: Pick<CommandReceiptRepository, 'find'>;
	notes: NoteDeps;
	interactions: Pick<InteractionDeps, 'interactions' | 'ids' | 'clock'>;
}

type ReplacingType = 'moment.capture' | 'note.add' | 'interaction.log';
/** Takes back what the earlier command's receipt says it wrote. */
type TakeBack<T extends ReplacingType> = (
	deps: ReplaceDeps,
	actor: CommandActor,
	written: unknown,
	payload: CommandPayloads[T]
) => Promise<void>;

const WrittenMoment = v.object({
	entryId: v.string(),
	anchorContactId: v.string(),
	createdContactIds: v.array(v.string()),
	writtenDigest: v.optional(v.string()),
	changeSetId: v.optional(v.string())
});
const WrittenNote = v.object({ noteId: v.string() });
const WrittenCall = v.object({ interactionId: v.string() });

const removerOf = (actor: CommandActor) => ({ ...viewerOf(actor), isAdmin: false });

const takeMomentBack: TakeBack<'moment.capture'> = async (deps, actor, written) => {
	const { changeSetId, entryId, anchorContactId, writtenDigest, createdContactIds } = v.parse(
		WrittenMoment,
		written
	);
	if (changeSetId) {
		const undone = await undoChangeSet(deps, actor, { id: changeSetId });
		if (undone.status === 'undone') {
			if (undone.kept.length > 0) throw new EarlierVersionChangedError();
			return;
		}
	}
	// Its set is a day old or undone: the receipt still tells the moment's own text.
	if (writtenDigest === undefined) throw new EarlierVersionChangedError();
	const moment = { entryId, digest: writtenDigest, contactId: anchorContactId };
	if ((await deps.moments.removeUntouched(actor, moment)) === 'changed')
		throw new EarlierVersionChangedError();
	// Writing the moment again would add them a second time.
	for (const id of createdContactIds)
		if (await deps.stores.contacts.findByIdVisibleTo(viewerOf(actor), id))
			throw new EarlierVersionChangedError();
};

const takeNoteBack: TakeBack<'note.add'> = async (deps, actor, written, { contactId }) => {
	const { noteId } = v.parse(WrittenNote, written);
	const all = await deps.notes.notes.listForContactVisibleTo(viewerOf(actor), contactId);
	const found = all.find(({ id }) => id === noteId);
	if (!found) return;
	if (found.updatedAt !== found.createdAt) throw new EarlierVersionChangedError();
	await removeNote(deps.notes, removerOf(actor), noteId);
};

const takeCallBack: TakeBack<'interaction.log'> = async (deps, actor, written, { contactId }) => {
	const { interactionId } = v.parse(WrittenCall, written);
	const { interactions } = deps.interactions;
	const all = await interactions.listForContactVisibleTo(viewerOf(actor), contactId);
	const found = all.find(({ id }) => id === interactionId);
	if (!found) return;
	if (found.updatedAt !== found.createdAt) throw new EarlierVersionChangedError();
	await removeInteraction(deps.interactions, removerOf(actor), interactionId);
};

/** `handlers` as the dispatcher calls them: one whose payload names an earlier version takes its place. */
export function replacingHandlers(deps: ReplaceDeps, handlers: CommandHandlers): CommandHandlers {
	const replacing =
		<T extends ReplacingType>(type: T, takeBack: TakeBack<T>) =>
		async (actor: CommandActor, payload: CommandPayloads[T]): Promise<CommandResults[T]> => {
			const { replaces } = payload;
			if (replaces === undefined) return handlers[type](actor, payload);
			return deps.uow.run(async () => {
				const earlier = await deps.receipts.find(replaces);
				// Without a receipt Stella never applied it, and there is nothing to replace.
				if (earlier) {
					const isOwn = earlier.memberId === actor.userId && earlier.type === type;
					if (!isOwn || earlier.status !== 'applied') throw new EarlierVersionChangedError();
					await takeBack(deps, actor, earlier.result, payload);
				}
				return handlers[type](actor, payload);
			});
		};
	return {
		...handlers,
		'moment.capture': replacing('moment.capture', takeMomentBack),
		'note.add': replacing('note.add', takeNoteBack),
		'interaction.log': replacing('interaction.log', takeCallBack)
	};
}
