import type { Logger } from '../../log/logger';
import type { Remover, Visibility, Viewer } from '../../access/visibility';
import type { Clock } from '../../clock';
import type { IdGenerator } from '../../id';
import type { ActivityOf } from '../activity/activity';
import type { RemovableRecord } from '../activity/removal';
import type { DeletedPhotoFiles, MediaStore } from '../media/avatars';
import type { UnitOfWork } from '../unit-of-work';
import type { HeldEntry } from './written';

export interface JournalAuthor {
	userId: string;
	householdId: string;
	defaultVisibility: Visibility;
}

export interface NewJournalEntry {
	id: string;
	/** The anchor: the first of `subjectIds`. */
	contactId: string;
	/** Everyone the entry is about, the anchor first (§2.20.3). */
	subjectIds: string[];
	createdBy: string;
	visibility: Visibility;
	/** The day the entry is *about*, as an ISO `YYYY-MM-DD` string (distinct from createdAt). */
	entryDate: string;
	title: string | null;
	/** Markdown source; rendered safely for display. */
	body: string;
	createdAt: number;
	updatedAt: number;
}

/** A journal entry as read back for display (the body is Markdown source). */
export interface JournalEntry extends NewJournalEntry {}

export interface JournalRepository {
	/** The author's entry for a specific day+visibility slot about these people, or null. */
	findDay(params: {
		authorId: string;
		subjectIds: readonly string[];
		entryDate: string;
		visibility: Visibility;
	}): Promise<JournalEntry | null>;
	insert(entry: NewJournalEntry): Promise<void>;
	/** Every write below touches only an entry about the household's people. */
	updateBody(params: {
		householdId: string;
		id: string;
		title: string | null;
		body: string;
		updatedAt: number;
	}): Promise<void>;
	/** Edits the title/body of an entry the author owns; its day and visibility are its identity and stay put (docs/dev/02 §2.20); returns whether such an entry existed. */
	updateOwn(params: {
		householdId: string;
		authorId: string;
		id: string;
		title: string | null;
		body: string;
		updatedAt: number;
	}): Promise<boolean>;
	/** Gives an owned entry exactly these subjects, the first its anchor, joining the author's entry about the same people that day if any; returns the id holding it, or null when the author owns no such entry. */
	setSubjectsOwn(params: {
		householdId: string;
		authorId: string;
		id: string;
		subjectIds: readonly string[];
		updatedAt: number;
	}): Promise<string | null>;
	/** Entries about a contact (anchor or subject) the viewer may see, newest day first. */
	listForContactVisibleTo(viewer: Viewer, contactId: string): Promise<JournalEntry[]>;
	/** One keyset page, newest day first; `before` excludes everything at or after that (entryDate, createdAt) point, so the previous page's last entry walks back without gaps or repeats. */
	listPageForContactVisibleTo(
		viewer: Viewer,
		contactId: string,
		opts: { limit: number; before?: JournalCursor }
	): Promise<JournalEntry[]>;
	/** The entry, when the remover may remove it (`authoredRemovableBy`); else null. */
	findRemovableBy(remover: Remover, id: string): Promise<RemovableRecord | null>;
	/** Deletes the entry, when the remover may (checked again here), with its photos, writing `audit` in the same transaction if one went; returns their files to unlink, or null when there was no such entry. */
	deleteRemovableBy(
		remover: Remover,
		id: string,
		audit: ActivityOf<'record.removed'> | null,
		/** Decided in the same transaction on what the entry holds; false keeps it. */
		onlyIf?: (held: HeldEntry) => boolean
	): Promise<DeletedPhotoFiles[] | 'changed' | null>;
	/** Replace an entry's @-mention links with exactly these contact ids (docs/dev/02 §2.20.1). */
	replaceMentions(householdId: string, journalEntryId: string, contactIds: string[]): Promise<void>;
	/** Contact ids an entry mentions. */
	listMentionedContactIds(journalEntryId: string): Promise<string[]>;
	/** Gives an entry exactly these tags (docs/dev/02 §2.20.2), each found by key in the household's set or added in this spelling; a tag no entry carries any more is swept. */
	replaceTags(householdId: string, journalEntryId: string, names: string[]): Promise<void>;
}

/** Opaque-ish cursor: the (entryDate, createdAt) of the last entry a client has seen. */
export interface JournalCursor {
	entryDate: string;
	createdAt: number;
}

export interface JournalPage {
	entries: JournalEntry[];
	/** Cursor to fetch the next (older) page, or null when the beginning is reached. */
	nextCursor: JournalCursor | null;
}

export interface JournalDeps {
	journal: JournalRepository;
	uow: UnitOfWork;
	/** Deleting an entry takes the bytes of the photos inside it. */
	media: Pick<MediaStore, 'delete'>;
	ids: IdGenerator;
	clock: Clock;
	log: Pick<Logger, 'error'>;
}

/** What writing into a day slot needs — the narrow part of `JournalDeps`. */
export interface JournalDayDeps {
	journal: Pick<
		JournalRepository,
		| 'findDay'
		| 'insert'
		| 'updateBody'
		| 'replaceMentions'
		| 'listMentionedContactIds'
		| 'replaceTags'
	>;
	uow: UnitOfWork;
	ids: IdGenerator;
	clock: Clock;
}
