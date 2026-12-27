import { TranslatableError } from '../../../i18n/translatable';
import { phrase } from '../../../i18n/phrase';
import type { Remover, Viewer } from '../../access/visibility';
import type { ContactDirectoryReads } from '../contacts/directory';
import { resolveForAudience } from '../mentions/resolve-for-audience';
import {
	editJournalEntry,
	removeEntryIf,
	type JournalDeps,
	type JournalEntry,
	type RemovalDeps
} from './journal';

// A member's own moment reworded or taken off by a sentence (docs/dev/02 §2.28.15).

/** An entry that is not there, or not the author's to change, said alike so a foreign id reveals nothing. */
export class JournalEntryGoneError extends TranslatableError {
	constructor() {
		super(phrase('errors.journal.gone'), 'JournalEntryGoneError');
	}
}

/** A moment that holds photos, which a sentence never takes away. */
export class JournalEntryHasPhotosError extends TranslatableError {
	constructor() {
		super(phrase('assistant.error.momentHasPhotos'), 'JournalEntryHasPhotosError');
	}
}

type OwnEntryDeps = Pick<JournalDeps, 'journal'>;

async function ownEntry(
	deps: OwnEntryDeps,
	viewer: Viewer,
	contactId: string,
	entryId: string
): Promise<JournalEntry> {
	const entries = await deps.journal.listForContactVisibleTo(viewer, contactId);
	const entry = entries.find((one) => one.id === entryId);
	if (!entry || entry.createdBy !== viewer.id) throw new JournalEntryGoneError();
	return entry;
}

/** Rewords the text of the author's own entry, keeping its day, visibility and people; mentions resolve for its audience only. */
export async function rewordOwnJournalEntry(
	deps: Parameters<typeof editJournalEntry>[0] &
		OwnEntryDeps & { directory: Pick<ContactDirectoryReads, 'listVisibleTo'> },
	author: { userId: string; householdId: string },
	input: { contactId: string; entryId: string; body: string; title: string | null }
): Promise<string> {
	const viewer = { id: author.userId, householdId: author.householdId };
	const entry = await ownEntry(deps, viewer, input.contactId, input.entryId);
	const resolved = resolveForAudience(
		await deps.directory.listVisibleTo(viewer),
		entry.visibility,
		input.body
	);
	const kept = await editJournalEntry(deps, author, {
		id: entry.id,
		title: input.title ?? entry.title,
		body: resolved.body,
		mentionIds: resolved.ids,
		subjectIds: entry.subjectIds
	});
	if (!kept) throw new JournalEntryGoneError();
	return kept;
}

/** Removes the author's own entry unless it holds a photo, whose bytes a sentence never touches. */
export async function removeOwnJournalEntry(
	deps: RemovalDeps,
	remover: Remover,
	contactId: string,
	entryId: string
): Promise<void> {
	await ownEntry(deps, remover, contactId, entryId);
	const removed = await removeEntryIf(
		deps,
		remover,
		entryId,
		(held) => held.photos.length === 0 && held.immichAssetIds.length === 0
	);
	if (removed === 'gone') throw new JournalEntryGoneError();
	if (removed === 'changed') throw new JournalEntryHasPhotosError();
}
