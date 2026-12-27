import { goto, preloadData } from '$app/navigation';
import type { EntryEdit } from '#lib/story/entry-edit.js';
import type { JournalDraft } from '#lib/story/journal-draft.js';
import type { Removals } from '#lib/undo/context.svelte.js';
import { HandBack } from '#lib/undo/hand-back.js';

// Module-wide as a toast outlives its page; both hold only the forms on screen, never a text (docs/dev/02 §2.20).

/** New moments cancelled on a journal page, by the person's id. */
export const discardedDrafts = new HandBack<JournalDraft>();

/** Edits cancelled, by the id of the person on whose page or journal they were made. */
export const discardedEdits = new HandBack<EntryEdit>();

/** Opens a person's journal without a filter; rejects when it cannot be read. */
export async function openJournal(
	removals: Pick<Removals, 'flush'>,
	contactId: string
): Promise<void> {
	// Sent first: the shell cancels a navigation while a removal waits, and a cancelled one rejects.
	await removals.flush();
	const journal = `/contacts/${contactId}/journal`;
	// Read before leaving: a page that cannot be read is loaded natively, which ends the toast and its text.
	const { type } = await preloadData(journal);
	if (type !== 'loaded') throw new Error(`journal not readable: ${type}`);
	await goto(journal);
}
