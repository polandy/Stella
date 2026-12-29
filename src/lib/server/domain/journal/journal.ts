import { deleteLeftFiles } from '../left-files';
import { TranslatableError } from '../../../i18n/translatable';
import { phrase } from '../../../i18n/phrase';
import { hashtagsIn } from '../../../hashtags/hashtags';
import type { Remover, Visibility, Viewer } from '../../access/visibility';
import { removalAudit } from '../activity/removal';
import { isWholeDay } from '../../../dates/calendar';
import { mentionsOtherThan } from '../../../mentions/mentions';
import { distinctSubjects, NoJournalSubjectError } from './subjects';
import { holdsOnly, type HeldEntry, type Written } from './written';
import type {
	JournalAuthor,
	JournalCursor,
	JournalDayDeps,
	JournalDeps,
	JournalEntry,
	JournalPage,
	JournalRepository
} from './journal-port';

export type {
	JournalAuthor,
	JournalCursor,
	JournalDayDeps,
	JournalDeps,
	JournalEntry,
	JournalPage,
	JournalRepository,
	NewJournalEntry
} from './journal-port';

export { entryDigest, type Written } from './written';

// An entry's slot is (people, author, day, visibility), its people the subjects anchor first (docs/dev/02 §2.20.3): saving the same slot again edits it, while a member may keep a private (only theirs to see) and a shared entry for the day.

/** An edit that would leave the entry without text; removing it is the delete's job. */
export class EmptyJournalEntryError extends TranslatableError {
	constructor() {
		super(phrase('errors.note.empty'), 'EmptyJournalEntryError');
	}
}

/** An entry belongs to one calendar day, written as `YYYY-MM-DD`. */
export class InvalidJournalDayError extends TranslatableError {
	constructor() {
		super(phrase('errors.journal.badDay'), 'InvalidJournalDayError');
	}
}

export interface SaveJournalEntryInput {
	contactId: string;
	/** Further people it is about, beside `contactId` (§2.20.3). */
	furtherSubjectIds?: string[];
	entryDate: string;
	body: string;
	title?: string | null;
	visibility?: Visibility;
}

const orNull = (value?: string | null): string | null => {
	const trimmed = (value ?? '').trim();
	return trimmed.length > 0 ? trimmed : null;
};

/** Creates the author's entry for that slot, or edits the one already there in place; returns the entry id. The caller must have verified the contact is visible to the author. */
export function saveJournalEntry(
	deps: JournalDayDeps,
	author: JournalAuthor,
	input: SaveJournalEntryInput
): Promise<string> {
	return deps.uow.run(() => saveInSlot(deps, author, input));
}

async function saveInSlot(
	deps: JournalDayDeps,
	author: JournalAuthor,
	input: SaveJournalEntryInput
): Promise<string> {
	const body = input.body.trim();
	if (body.length === 0) throw new EmptyJournalEntryError();
	if (!isWholeDay(input.entryDate)) throw new InvalidJournalDayError();

	const visibility = input.visibility ?? author.defaultVisibility;
	const title = orNull(input.title);
	const now = deps.clock.now();

	const subjectIds = distinctSubjects([input.contactId, ...(input.furtherSubjectIds ?? [])]);
	const existing = await deps.journal.findDay({
		authorId: author.userId,
		subjectIds,
		entryDate: input.entryDate,
		visibility
	});
	if (existing) {
		await deps.journal.updateBody({
			householdId: author.householdId,
			id: existing.id,
			title,
			body,
			updatedAt: now
		});
		await deps.journal.replaceTags(author.householdId, existing.id, hashtagsIn(body));
		return existing.id;
	}

	const id = deps.ids.next();
	await deps.journal.insert({
		id,
		contactId: input.contactId,
		subjectIds,
		createdBy: author.userId,
		visibility,
		entryDate: input.entryDate,
		title,
		body,
		createdAt: now,
		updatedAt: now
	});
	await deps.journal.replaceTags(author.householdId, id, hashtagsIn(body));
	return id;
}

export interface EditJournalEntryInput {
	id: string;
	body: string;
	title?: string | null;
	/** The people it names, resolved for its audience. */
	mentionIds: string[];
	/** Everyone it is about, the anchor first, already checked for its audience (§2.20.3). */
	subjectIds: string[];
}

/** Edits the text and people of an owned entry in place (day and visibility are its identity, docs/dev/02 §2.20); people made equal to another of the author's entries that day join it; returns the id holding it, or null when no such owned entry existed. */
export function editJournalEntry(
	deps: Pick<JournalDeps, 'clock' | 'uow'> & {
		journal: Pick<
			JournalRepository,
			'updateOwn' | 'replaceTags' | 'replaceMentions' | 'setSubjectsOwn'
		>;
	},
	author: Pick<JournalAuthor, 'userId' | 'householdId'>,
	input: EditJournalEntryInput
): Promise<string | null> {
	return deps.uow.run(() => editInPlace(deps, author, input));
}

async function editInPlace(
	deps: Parameters<typeof editJournalEntry>[0],
	author: Pick<JournalAuthor, 'userId' | 'householdId'>,
	input: EditJournalEntryInput
): Promise<string | null> {
	const body = input.body.trim();
	if (body.length === 0) throw new EmptyJournalEntryError();
	const subjectIds = distinctSubjects(input.subjectIds);
	if (subjectIds.length === 0) throw new NoJournalSubjectError();
	const updatedAt = deps.clock.now();
	const own = await deps.journal.updateOwn({
		householdId: author.householdId,
		authorId: author.userId,
		id: input.id,
		title: orNull(input.title),
		body,
		updatedAt
	});
	if (!own) return null;
	await deps.journal.replaceTags(author.householdId, input.id, hashtagsIn(body));
	await setJournalMentions(
		deps,
		author.householdId,
		input.id,
		mentionsOtherThan(input.mentionIds, subjectIds)
	);
	return deps.journal.setSubjectsOwn({
		householdId: author.householdId,
		authorId: author.userId,
		id: input.id,
		subjectIds,
		updatedAt
	});
}

/** The journal entries on a contact the viewer may see, newest day first. */
export async function listJournalForContact(
	deps: Pick<JournalDeps, 'journal'>,
	viewer: Viewer,
	contactId: string
): Promise<JournalEntry[]> {
	return deps.journal.listForContactVisibleTo(viewer, contactId);
}

/** One page for infinite scroll, newest first, fetching one extra row to know whether an older page exists and hand back the next cursor; the caller must have verified the contact is visible. */
export async function listJournalPage(
	deps: Pick<JournalDeps, 'journal'>,
	viewer: Viewer,
	contactId: string,
	opts: { limit: number; before?: JournalCursor }
): Promise<JournalPage> {
	const limit = Math.max(1, Math.min(Math.trunc(opts.limit), 100));
	const rows = await deps.journal.listPageForContactVisibleTo(viewer, contactId, {
		limit: limit + 1,
		before: opts.before
	});
	const hasMore = rows.length > limit;
	const entries = hasMore ? rows.slice(0, limit) : rows;
	const last = entries.at(-1);
	return {
		entries,
		nextCursor: hasMore && last ? { entryDate: last.entryDate, createdAt: last.createdAt } : null
	};
}

/** Rebuilds an entry's mention links wholesale (docs/dev/02 §2.20.1); the caller resolves them against the entry's audience and drops any self-reference first. */
export async function setJournalMentions(
	deps: { journal: Pick<JournalRepository, 'replaceMentions'> },
	householdId: string,
	journalEntryId: string,
	contactIds: string[]
): Promise<void> {
	await deps.journal.replaceMentions(householdId, journalEntryId, [...new Set(contactIds)]);
}

/** Removes an entry (its author's always, an admin's when shared, docs/dev/03 §3.7) and its photos' bytes, rows first so a failure leaves only a harmless file; a removal by someone else is told to the household in the same transaction. */
export async function removeJournalEntry(
	deps: RemovalDeps,
	remover: Remover,
	id: string
): Promise<boolean> {
	return (await remove(deps, remover, id)) === 'removed';
}

/** The undo of one save: the entry goes only while it holds nothing but what that save wrote. */
export function removeUntouchedEntry(
	deps: RemovalDeps,
	remover: Remover,
	id: string,
	written: Written
): Promise<Removed> {
	return remove(deps, remover, id, (held) => holdsOnly(held, written));
}

/** Removes the entry unless `onlyIf` says it holds more than it should; the repository decides it in the removing transaction. */
export const removeEntryIf = (
	deps: RemovalDeps,
	remover: Remover,
	id: string,
	onlyIf: (held: HeldEntry) => boolean
): Promise<Removed> => remove(deps, remover, id, onlyIf);

export type RemovalDeps = Pick<JournalDeps, 'journal' | 'ids' | 'clock' | 'log'> & {
	/** Removing only ever deletes files. */
	media: Pick<JournalDeps['media'], 'delete'>;
};
export type Removed = 'removed' | 'changed' | 'gone';

async function remove(
	deps: RemovalDeps,
	remover: Remover,
	id: string,
	onlyIf?: (held: HeldEntry) => boolean
): Promise<Removed> {
	const found = await deps.journal.findRemovableBy(remover, id);
	if (!found) return 'gone';
	const audit = removalAudit(deps, remover, 'journal_entry', found);
	const files = await deps.journal.deleteRemovableBy(remover, id, audit, onlyIf);
	if (files === null) return 'gone';
	if (files === 'changed') return 'changed';
	await deleteLeftFiles(
		deps,
		files.flatMap((file) => [file.filePath, file.thumbPath])
	);
	return 'removed';
}

/** Text for one day slot, its mentions already resolved to the people it names. */
export interface JournalDayAddition {
	contactId: string;
	/** Further people it is about, beside `contactId` (§2.20.3). */
	furtherSubjectIds?: string[];
	entryDate: string;
	visibility: Visibility;
	title: string | null;
	/** Markdown with canonical mention tokens. */
	body: string;
	/** Who else it names; merged with the slot's existing mentions. */
	mentionIds: string[];
}

/** What the journal page and a moment both write (docs/dev/02 §2.20, §2.22.1): a new entry in its day slot, or appended to the one there, an existing title kept and an untitled day taking the new one; returns the entry's id. */
export function addToJournalDay(
	deps: JournalDayDeps,
	author: JournalAuthor,
	addition: JournalDayAddition
): Promise<string> {
	return deps.uow.run(() => addInSlot(deps, author, addition));
}

async function addInSlot(
	deps: JournalDayDeps,
	author: JournalAuthor,
	addition: JournalDayAddition
): Promise<string> {
	const body = addition.body.trim();
	if (body.length === 0) throw new EmptyJournalEntryError();
	const subjectIds = distinctSubjects([addition.contactId, ...(addition.furtherSubjectIds ?? [])]);
	const mentionIds = mentionsOtherThan(addition.mentionIds, subjectIds);
	const sameDay = await deps.journal.findDay({
		authorId: author.userId,
		subjectIds,
		entryDate: addition.entryDate,
		visibility: addition.visibility
	});
	if (!sameDay) {
		const entryId = await saveJournalEntry(deps, author, addition);
		await setJournalMentions(deps, author.householdId, entryId, mentionIds);
		return entryId;
	}
	const day = `${sameDay.body}\n\n${body}`;
	await deps.journal.updateBody({
		householdId: author.householdId,
		id: sameDay.id,
		title: sameDay.title ?? addition.title,
		body: day,
		updatedAt: deps.clock.now()
	});
	await deps.journal.replaceTags(author.householdId, sameDay.id, hashtagsIn(day));
	await setJournalMentions(deps, author.householdId, sameDay.id, [
		...(await deps.journal.listMentionedContactIds(sameDay.id)),
		...mentionIds
	]);
	return sameDay.id;
}
