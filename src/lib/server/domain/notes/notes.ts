import { TranslatableError } from '../../../i18n/translatable';
import { phrase } from '../../../i18n/phrase';
import type { Remover, Visibility, Viewer } from '../../access/visibility';
import type { ActivityOf } from '../activity/activity';
import type { RemovableRecord } from '../activity/removal';
import type { Clock } from '../../clock';
import type { IdGenerator } from '../../id';

// Notes are child records of a contact, their visibility enforced by the adapter's central scoping (docs/dev/02 §2.5).

/** An edit that would leave the note without text; removing it is the delete's job. */
export class EmptyNoteError extends TranslatableError {
	constructor() {
		super(phrase('errors.note.empty'), 'EmptyNoteError');
	}
}

/** A note that is not there, or not the member's to remove, said alike so that a foreign id reveals nothing. */
export class NoteGoneError extends TranslatableError {
	constructor() {
		super(phrase('errors.note.gone'), 'NoteGoneError');
	}
}

export interface NoteCreator {
	userId: string;
	householdId: string;
	defaultVisibility: Visibility;
}

export interface NewNote {
	id: string;
	contactId: string;
	createdBy: string;
	visibility: Visibility;
	title: string | null;
	body: string;
	isPinned: boolean;
	createdAt: number;
	updatedAt: number;
}

/** A note as read back for display (the body is Markdown source). */
export interface Note extends NewNote {
	/** Who wrote it; read from the author's own record. */
	authorName?: string;
}

/** What an edit needs to know of a note its author may edit (docs/dev/03 §3.7). */
export interface EditableNote {
	id: string;
	contactId: string;
	visibility: Visibility;
}

export interface NoteRepository {
	insert(note: NewNote): Promise<void>;
	/** Notes on a contact the viewer may see, pinned first then newest. */
	listForContactVisibleTo(viewer: Viewer, contactId: string): Promise<Note[]>;
	/** Rebuild a note's @-mention links to exactly these contacts (docs/dev/02 §2.20.1). */
	replaceMentions(noteId: string, contactIds: string[]): Promise<void>;
	/** The people a note references, for the reverse lookup. */
	listMentionedContactIds(noteId: string): Promise<string[]>;
	/** The author's note, while they may edit it (`authoredEditableBy`); else null. */
	findOwn(author: Viewer, id: string): Promise<EditableNote | null>;
	/** Rewrites the title, body and visibility of a note the author may edit, checked again at the write; whether it did. */
	updateOwn(
		author: Viewer,
		p: { id: string; title: string | null; body: string; visibility: Visibility; updatedAt: number }
	): Promise<boolean>;
	/** The note, when the remover may remove it (`authoredRemovableBy`); else null. */
	findRemovableBy(remover: Remover, id: string): Promise<RemovableRecord | null>;
	/** Deletes the note when the remover may (checked again here) with its mentions, writing `audit` in the same transaction if one went; whether it did. */
	deleteRemovableBy(
		remover: Remover,
		id: string,
		audit: ActivityOf<'record.removed'> | null
	): Promise<boolean>;
}

export interface NoteDeps {
	notes: NoteRepository;
	ids: IdGenerator;
	clock: Clock;
}

export interface CreateNoteInput {
	contactId: string;
	title?: string | null;
	body: string;
	visibility?: Visibility;
	isPinned?: boolean;
}

export const orNull = (value?: string | null): string | null => {
	const trimmed = (value ?? '').trim();
	return trimmed.length > 0 ? trimmed : null;
};

/** Create a note on a contact. The caller must have verified the contact is visible. */
export async function createNote(
	deps: NoteDeps,
	creator: NoteCreator,
	input: CreateNoteInput
): Promise<string> {
	const body = input.body.trim();
	if (body.length === 0) {
		throw new Error('A note needs some content.');
	}

	const now = deps.clock.now();
	const id = deps.ids.next();
	await deps.notes.insert({
		id,
		contactId: input.contactId,
		createdBy: creator.userId,
		visibility: input.visibility ?? creator.defaultVisibility,
		title: orNull(input.title),
		body,
		isPinned: input.isPinned ?? false,
		createdAt: now,
		updatedAt: now
	});
	return id;
}

/** List the notes on a contact that the viewer may see. */
export async function listNotesForContact(
	deps: Pick<NoteDeps, 'notes'>,
	viewer: Viewer,
	contactId: string
): Promise<Note[]> {
	return deps.notes.listForContactVisibleTo(viewer, contactId);
}

/** Points a note's mention links at exactly the people its body names (docs/dev/02 §2.20.1), called after the write; duplicates collapse to one link. */
export async function setNoteMentions(
	deps: { notes: Pick<NoteRepository, 'replaceMentions'> },
	noteId: string,
	contactIds: string[]
): Promise<void> {
	await deps.notes.replaceMentions(noteId, [...new Set(contactIds)]);
}
