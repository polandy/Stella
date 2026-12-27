import { createCircle, type CircleDeps, type MemberRoleDeps } from '../circles/circles';
import { setMembersRole } from '../circles/members';
import { renameCircle, type UpdateCircleDeps } from '../circles/update-circle';
import type { ContactDeps, ContactLookup } from '../contacts/contacts';
import type { ContactDirectoryReads } from '../contacts/directory';
import { describeContact, setGender } from '../contacts/profile';
import { ContactGoneError, requireVisibleContact } from '../contacts/require-visible';
import type { JournalDeps } from '../journal/journal';
import { removeOwnJournalEntry, rewordOwnJournalEntry } from '../journal/own-entry';
import { withNamesakeContext, type NamesakeContextDeps } from '../mentions/namesake-context';
import { editNote, type EditNoteDeps } from '../notes/edit-note';
import { NoteGoneError } from '../notes/notes';
import type { CommandActor, CommandHandlers } from './dispatch';

// The commands for a member's own moments and notes, the description, the gender and circles (docs/dev/02 §2.28.15).

export interface OwnRecordContexts {
	contacts: ContactLookup;
	directory: Pick<ContactDirectoryReads, 'listVisibleTo'>;
	namesakeContextDeps: NamesakeContextDeps;
	journalDeps: JournalDeps;
	noteDeps: Omit<EditNoteDeps, 'directory'>;
	contactDeps: ContactDeps;
	circleDeps: CircleDeps;
	updateCircleDeps: UpdateCircleDeps;
	memberRoleDeps: MemberRoleDeps;
}

type OwnType =
	| 'journal.edit'
	| 'journal.remove'
	| 'note.edit'
	| 'contact.describe'
	| 'contact.setGender'
	| 'circle.create'
	| 'circle.rename'
	| 'circle.setRole';

const viewerOf = ({ userId, householdId }: Pick<CommandActor, 'userId' | 'householdId'>) => ({
	id: userId,
	householdId
});

/** One that could not see the person (any more) refuses the command. */
function writtenTo(contactId: string, written: boolean) {
	if (!written) throw new ContactGoneError();
	return { contactId };
}

export function ownRecordHandlers(ctx: OwnRecordContexts): Pick<CommandHandlers, OwnType> {
	const { contacts, directory, namesakeContextDeps, journalDeps, contactDeps } = ctx;
	return {
		'journal.edit': async (actor, { contactId, entryId, body, title }) => {
			await requireVisibleContact(contacts, actor, contactId);
			await withNamesakeContext(namesakeContextDeps, viewerOf(actor), () =>
				rewordOwnJournalEntry({ ...journalDeps, directory }, actor, {
					contactId,
					entryId,
					body,
					title
				})
			);
			return { entryId };
		},
		'journal.remove': async (actor, { contactId, entryId }) => {
			await requireVisibleContact(contacts, actor, contactId);
			const remover = { ...viewerOf(actor), isAdmin: actor.isAdmin === true };
			await removeOwnJournalEntry(journalDeps, remover, contactId, entryId);
			return { entryId };
		},
		'note.edit': async (actor, { contactId, noteId, body, title, visibility }) => {
			await requireVisibleContact(contacts, actor, contactId);
			const edited = await withNamesakeContext(namesakeContextDeps, viewerOf(actor), () =>
				editNote({ ...ctx.noteDeps, directory }, actor, {
					id: noteId,
					title,
					body,
					...(visibility && { visibility })
				})
			);
			if (!edited) throw new NoteGoneError();
			return { noteId };
		},
		'contact.describe': async (actor, { contactId, description }) =>
			writtenTo(
				contactId,
				await describeContact(contactDeps, viewerOf(actor), contactId, description)
			),
		'contact.setGender': async (actor, { contactId, gender }) =>
			writtenTo(contactId, await setGender(contactDeps, viewerOf(actor), contactId, gender)),
		'circle.create': async (actor, { name }) => ({
			circleId: await createCircle(
				ctx.circleDeps,
				{ userId: actor.userId, householdId: actor.householdId, defaultVisibility: 'shared' },
				{ name }
			)
		}),
		'circle.rename': async (actor, { circleId, name }) => {
			await renameCircle(ctx.updateCircleDeps, viewerOf(actor), circleId, name);
			return { circleId };
		},
		'circle.setRole': async (actor, { contactId, circleId, role }) => {
			await requireVisibleContact(contacts, actor, contactId);
			await setMembersRole(ctx.memberRoleDeps, viewerOf(actor), circleId, [contactId], role);
			return { circleId };
		}
	};
}
