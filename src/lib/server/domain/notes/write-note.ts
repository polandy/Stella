import { mentionsOtherThan } from '../../../mentions/mentions';
import type { Visibility } from '../../access/visibility';
import type { ContactLookup } from '../contacts/contacts';
import type { ContactDirectoryReads } from '../contacts/directory';
import { requireVisibleContact } from '../contacts/require-visible';
import { resolveForAudience } from '../mentions/resolve-for-audience';
import { createNote, setNoteMentions, type NoteDeps } from './notes';

// The person must be visible, mentions resolve against the note's audience only so one never widens access, and its own subject is no mention; one use-case so the page and `note.add` (docs/dev/02 §2.18.1) cannot drift (docs/dev/02 §2.5, §2.20.1).

export interface WriteNoteDeps extends NoteDeps {
	contacts: ContactLookup;
	/** Whom an @-mention can name: the people the author sees. */
	directory: Pick<ContactDirectoryReads, 'listVisibleTo'>;
}

export interface WriteNoteInput {
	contactId: string;
	/** Markdown with typed `@Handle`s and/or canonical mention tokens. */
	body: string;
	visibility: Visibility;
	isPinned: boolean;
}

/** Write a note on a person the author can see; returns its id. */
export async function writeNote(
	deps: WriteNoteDeps,
	author: { userId: string; householdId: string },
	input: WriteNoteInput
): Promise<{ noteId: string }> {
	await requireVisibleContact(deps.contacts, author, input.contactId);
	const viewer = { id: author.userId, householdId: author.householdId };

	const resolved = resolveForAudience(
		await deps.directory.listVisibleTo(viewer),
		input.visibility,
		input.body
	);
	const noteId = await createNote(
		deps,
		{ ...author, defaultVisibility: input.visibility },
		{
			contactId: input.contactId,
			body: resolved.body,
			visibility: input.visibility,
			isPinned: input.isPinned
		}
	);
	await setNoteMentions(deps, noteId, mentionsOtherThan(resolved.ids, [input.contactId]));
	return { noteId };
}
