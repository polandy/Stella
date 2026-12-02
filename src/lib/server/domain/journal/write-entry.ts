import { mentionsOtherThan } from '../../../mentions/mentions';
import type { Visibility } from '../../access/visibility';
import type { ContactLookup } from '../contacts/contacts';
import type { ContactDirectoryReads } from '../contacts/directory';
import { requireVisibleContact } from '../contacts/require-visible';
import { resolveForAudience } from '../mentions/resolve-for-audience';
import { addToJournalDay, type JournalDayDeps } from './journal';

// Writing is an addition, appended to a day that already holds an entry, so an entry kept on a phone (docs/dev/02 §2.18.1) arriving days later overwrites nothing; changing it is `editJournalEntry`'s job.

export interface WriteJournalEntryDeps extends JournalDayDeps {
	contacts: ContactLookup;
	/** Whom an @-mention can name: the people the author sees. */
	directory: Pick<ContactDirectoryReads, 'listVisibleTo'>;
}

export interface WriteJournalEntryInput {
	contactId: string;
	entryDate: string;
	title: string | null;
	/** Markdown with typed `@Handle`s and/or canonical mention tokens. */
	body: string;
	visibility: Visibility;
}

/** Writes on the journal of a person the author can see; mentions resolve against the entry's audience only, so one never widens access, and the person the journal is about is not their own mention. */
export async function writeJournalEntry(
	deps: WriteJournalEntryDeps,
	author: { userId: string; householdId: string },
	input: WriteJournalEntryInput
): Promise<{
	entryId: string;
	anchorContactId: string;
	visibility: Visibility;
}> {
	await requireVisibleContact(deps.contacts, author, input.contactId);
	const viewer = { id: author.userId, householdId: author.householdId };
	const resolved = resolveForAudience(
		await deps.directory.listVisibleTo(viewer),
		input.visibility,
		input.body
	);
	const entryId = await addToJournalDay(
		deps,
		{ ...author, defaultVisibility: input.visibility },
		{
			contactId: input.contactId,
			entryDate: input.entryDate,
			visibility: input.visibility,
			title: input.title,
			body: resolved.body,
			mentionIds: mentionsOtherThan(resolved.ids, [input.contactId])
		}
	);
	return {
		entryId,
		anchorContactId: input.contactId,
		visibility: input.visibility
	};
}
