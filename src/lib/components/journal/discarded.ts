import type { EntryEdit } from '#lib/story/entry-edit.js';
import { holdsNoMoreThan, type JournalDraft } from '#lib/story/journal-draft.js';
import type { UnsavedDrafts } from '#lib/story/unsaved-drafts.js';
import { HandBack } from '#lib/undo/hand-back.js';

// Module-wide as a toast outlives its page; both hold only the forms on screen, never a text (docs/dev/02 §2.20).

/** What stood in a new moment's form when it was cancelled. */
export interface PutAway {
	draft: JournalDraft;
	/** It had come back unsaved, photos it lost then included. */
	isBack: boolean;
	hadPhotos: boolean;
	/** Still under the veil: it was never shown since it came back. */
	isHidden: boolean;
}

/** New moments cancelled on a journal page, by the person's id. */
export const discardedDrafts = new HandBack<PutAway>();

/** Edits cancelled, by the id of the person on whose page or journal they were made. */
export const discardedEdits = new HandBack<EntryEdit>();

/** Saves handed to the outbox after their form was left, for a form opened since that still shows them. */
export const sentBehind = new HandBack<JournalDraft>();

/** The outbox holds a save, so its draft is forgotten; once its form `isLeft`, only where nothing else was written since, on the device and in a form opened since. */
export function forgetSent(
	drafts: UnsavedDrafts,
	contactId: string,
	{ draft, today, isLeft }: { draft: JournalDraft; today: string; isLeft: boolean }
): void {
	if (!isLeft) return drafts.forget(contactId);
	const since = drafts.read(contactId, today);
	if (since && holdsNoMoreThan(since.draft, draft)) drafts.forget(contactId);
	void sentBehind.give(contactId, draft, async () => {});
}

/** A save refused after its form was left goes to the journal's form on screen, else is set aside on the device until one can take it. */
export async function keepRefused(
	drafts: UnsavedDrafts,
	contactId: string,
	refused: { draft: JournalDraft; hadPhotos: boolean; today: string }
): Promise<void> {
	const { draft, hadPhotos, today } = refused;
	const left = { draft, isBack: true, hadPhotos, isHidden: false };
	if (await discardedDrafts.give(contactId, left, async () => {})) return;
	drafts.setAside(contactId, draft, { today, hadPhotos });
}

/** How a journal is reached: the pending removals and SvelteKit's navigation. */
export interface JournalWay {
	flush: () => Promise<void>;
	preloadData: (href: string) => Promise<{ type: string }>;
	goto: (href: string) => Promise<void>;
}

/** Opens a person's journal without a filter; rejects when it cannot be read. */
export async function openJournal(way: JournalWay, contactId: string): Promise<void> {
	// Sent first: the shell cancels a navigation while a removal waits, and a cancelled one rejects.
	await way.flush();
	const journal = `/contacts/${contactId}/journal`;
	// Read before leaving: a page that cannot be read is loaded natively, which ends the toast and its text.
	const { type } = await way.preloadData(journal);
	if (type !== 'loaded') throw new Error(`journal not readable: ${type}`);
	await way.goto(journal);
}
