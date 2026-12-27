import type { LibraryPhoto } from '#lib/immich/library.js';

// What an entry's editor holds until it is saved, kept by the toast's *Undo* after *Cancel* (docs/dev/02 §2.20).

/** What the editor needs of an entry to start from. */
export interface EditableEntry {
	id: string;
	title: string | null;
	bodyForEdit: string | null;
	subjects: readonly { id: string }[];
}

interface EditedFields {
	title: string;
	/** The text as stored, with picked people as id tokens. */
	body: string;
	subjectIds: string[];
}

export interface EntryEdit extends EditedFields {
	/** The entry being edited. */
	id: string;
	/** The fields as the editor opened, to tell whether anything changed. */
	before: EditedFields;
	/** Stored photos marked to go on save. */
	removing: string[];
	/** Immich references marked to go on save, by asset id. */
	unlinking: string[];
	/** Pictures picked on the device, stored on save. */
	files: File[];
	/** Immich photos picked, referred to on save. */
	linking: LibraryPhoto[];
	/** Stored by a save whose text was then refused; the next save names them for its *Undo*. */
	storedPhotoIds: string[];
	storedAssetIds: string[];
}

export function editOf(entry: EditableEntry): EntryEdit {
	const fields = () => ({
		title: entry.title ?? '',
		body: entry.bodyForEdit ?? '',
		subjectIds: entry.subjects.map((subject) => subject.id)
	});
	return {
		id: entry.id,
		...fields(),
		before: fields(),
		removing: [],
		unlinking: [],
		files: [],
		linking: [],
		storedPhotoIds: [],
		storedAssetIds: []
	};
}

const samePeople = (a: readonly string[], b: readonly string[]) =>
	a.length === b.length && a.every((id) => b.includes(id));

/** Whether cancelling loses a change. */
export function isEdited(edit: EntryEdit): boolean {
	return (
		edit.title !== edit.before.title ||
		edit.body !== edit.before.body ||
		!samePeople(edit.subjectIds, edit.before.subjectIds) ||
		[edit.removing, edit.unlinking, edit.files, edit.linking].some((photos) => photos.length > 0)
	);
}
