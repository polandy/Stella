import type { EntryEdit } from '#lib/story/entry-edit.js';
import type { JournalDraft } from '#lib/story/journal-draft.js';
import { HandBack } from '#lib/undo/hand-back.js';

// Module-wide as a toast outlives its page; both hold only the forms on screen, never a text (docs/dev/02 §2.20).

/** New moments cancelled on a journal page, by the person's id. */
export const discardedDrafts = new HandBack<JournalDraft>();

/** Edits cancelled, by the id of the person on whose page or journal they were made. */
export const discardedEdits = new HandBack<EntryEdit>();
