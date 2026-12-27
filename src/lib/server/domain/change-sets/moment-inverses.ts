import * as v from 'valibot';
import { hashtagsIn } from '../../../hashtags/hashtags';
import type { Viewer } from '../../access/visibility';
import type { ContactLookup } from '../contacts/contacts';
import type { JournalRepository } from '../journal/journal';

// What puts a member's own moment back as it was (docs/dev/02 §2.23, §2.28.5).

const text = v.nullable(v.string());
const count = v.nullable(v.number());
const visibility = v.picklist(['shared', 'private']);
const Entry = v.object({
	id: v.string(),
	contactId: v.string(),
	subjectIds: v.array(v.string()),
	createdBy: v.string(),
	visibility,
	entryDate: v.string(),
	title: text,
	body: v.string(),
	createdAt: v.number(),
	updatedAt: v.number(),
	mentions: v.array(v.string())
});

/** A moment's photo row, whole; its files stay on disk while a set may bring it back. */
const Photo = v.object({
	id: v.string(),
	householdId: v.string(),
	contactId: text,
	createdBy: v.string(),
	visibility,
	filePath: v.string(),
	thumbPath: v.string(),
	viewPath: text,
	mime: v.string(),
	width: count,
	height: count,
	sizeBytes: count,
	caption: text,
	takenAt: text,
	pinnedAt: count,
	createdAt: v.number()
});

const Pictures = v.object({
	photos: v.array(Photo),
	immich: v.array(v.object({ assetId: v.string(), addedAt: v.number() }))
});
/** A moment's own photos and the Immich photos it refers to. */
export type MomentPictures = v.InferOutput<typeof Pictures>;

export const MomentChange = v.object({
	of: v.literal('moment'),
	before: Entry,
	/** Null when the moment was removed. */
	after: v.nullable(Entry),
	planIds: v.array(v.string()),
	/** Set when the change may have touched them: a save or an edit made by hand. */
	pictures: v.optional(v.object({ before: Pictures, after: Pictures }))
});
export type MomentChange = v.InferOutput<typeof MomentChange>;

export interface MomentRowStore {
	/** The outings that keep the moment as theirs, which its removal forgets. */
	momentPlanIds(entryId: string): Promise<string[]>;
	relinkMoment(entryId: string, planIds: readonly string[]): Promise<void>;
	/** Takes the moment off every outing but these. */
	unlinkMoment(entryId: string, exceptPlanIds: readonly string[]): Promise<void>;
	/** The viewer's own moments of a day, so that a save joining one knows what it said. */
	ownMomentsOn(
		viewer: Viewer,
		entryDate: string,
		visibility: 'shared' | 'private'
	): Promise<{ id: string; contactId: string }[]>;
	picturesOf(entryId: string): Promise<MomentPictures>;
	/** Gives the moment exactly these; the files of a row taken away stay (`pruneChangeSets`). */
	setPictures(entryId: string, pictures: MomentPictures): Promise<void>;
}

export interface MomentStores {
	contacts: ContactLookup;
	journal: Pick<
		JournalRepository,
		| 'listForContactVisibleTo'
		| 'listMentionedContactIds'
		| 'findDay'
		| 'insert'
		| 'updateOwn'
		| 'setSubjectsOwn'
		| 'replaceMentions'
		| 'replaceTags'
	>;
	own: MomentRowStore;
}

export async function entryOf(
	{ journal }: Pick<MomentStores, 'journal'>,
	viewer: Viewer,
	contactId: string,
	id: string
) {
	const all = await journal.listForContactVisibleTo(viewer, contactId);
	const entry = all.find((one) => one.id === id);
	if (!entry) return null;
	const named = await journal.listMentionedContactIds(id);
	return v.parse(Entry, { ...entry, mentions: named.toSorted() });
}

export const alike = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const pictureIds = ({ photos, immich }: MomentPictures) => [
	photos.map((one) => one.id).toSorted(),
	immich.map((one) => one.assetId).toSorted()
];
const samePictures = (a: MomentPictures, b: MomentPictures) => alike(pictureIds(a), pictureIds(b));

/** Whether the viewer sees every one of them. */
export async function seesAll(
	{ contacts }: Pick<MomentStores, 'contacts'>,
	viewer: Viewer,
	ids: readonly string[]
) {
	for (const id of ids) if (!(await contacts.findByIdVisibleTo(viewer, id))) return false;
	return true;
}

/** Puts the moment back; false, with nothing written, when it says or holds something else since. */
export async function momentBack(
	stores: MomentStores,
	viewer: Viewer,
	contactId: string,
	{ before, after, planIds, pictures }: MomentChange
): Promise<boolean> {
	const now = await entryOf(stores, viewer, contactId, before.id);
	if (!alike(now, after)) return false;
	const { id, mentions: named, ...entry } = before;
	if (!(await seesAll(stores, viewer, [...entry.subjectIds, ...named]))) return false;
	if (pictures && !samePictures(await stores.own.picturesOf(id), pictures.after)) return false;
	const { householdId } = viewer;
	const { subjectIds, createdBy: authorId, entryDate, visibility } = entry;
	// One moment a day for the same people: a newer one keeps the place.
	const inPlace = await stores.journal.findDay({ authorId, subjectIds, entryDate, visibility });
	if (inPlace && inPlace.id !== now?.id) return false;
	if (now) {
		const { title, body, updatedAt } = entry;
		const own = { householdId, authorId: viewer.id, id };
		if (!(await stores.journal.updateOwn({ ...own, title, body, updatedAt }))) return false;
		if (pictures) {
			await stores.own.setPictures(id, pictures.before);
			await stores.own.unlinkMoment(id, planIds);
		}
		if (!alike(now.subjectIds, subjectIds))
			await stores.journal.setSubjectsOwn({ ...own, subjectIds, updatedAt });
	} else {
		await stores.journal.insert({ id, ...entry });
		await stores.own.relinkMoment(id, planIds);
	}
	await stores.journal.replaceTags(householdId, id, hashtagsIn(entry.body));
	await stores.journal.replaceMentions(householdId, id, named);
	return true;
}
