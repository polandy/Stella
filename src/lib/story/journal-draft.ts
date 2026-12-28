import type { LibraryPhoto } from '#lib/immich/library.js';

// What stands in the journal page's form for a new moment, kept by the toast's *Undo* after *Cancel* (docs/dev/02 §2.20).

export interface JournalDraft {
	title: string;
	/** The text as stored, with picked people as id tokens. */
	body: string;
	/** Null until a day is picked: the form then follows today. */
	day: string | null;
	visibility: 'shared' | 'private';
	/** Pictures picked on the device. */
	files: readonly File[];
	/** Photos picked from Immich, to be referred to (docs/dev/04 ADR-132). */
	linking: readonly LibraryPhoto[];
}

export const EMPTY_DRAFT: JournalDraft = {
	title: '',
	body: '',
	day: null,
	visibility: 'shared',
	files: [],
	linking: []
};

/** Whether cancelling loses something the reader wrote or picked; a day or an audience alone is not. */
export function isWorthUndo(draft: JournalDraft): boolean {
	return (
		draft.title.trim() !== '' ||
		draft.body.trim() !== '' ||
		draft.files.length > 0 ||
		draft.linking.length > 0
	);
}

/** Whether `form` holds nothing beyond `sent`, whose photos a form brought back does not have. */
export function holdsNoMoreThan(form: JournalDraft, sent: JournalDraft): boolean {
	return (
		form.title.trim() === sent.title.trim() &&
		form.body.trim() === sent.body.trim() &&
		form.visibility === sent.visibility &&
		form.files.length === 0 &&
		form.linking.length === 0
	);
}

/** `linking` with the photos `picked` after it, each once and none the entry has `referred` to already; at most `limit`. */
export function withPicked(
	linking: readonly LibraryPhoto[],
	picked: readonly LibraryPhoto[],
	{ referred = [], limit }: { referred?: readonly string[]; limit?: number } = {}
): LibraryPhoto[] {
	const known = new Set([...referred, ...linking.map((photo) => photo.id)]);
	return [...linking, ...picked.filter((photo) => !known.has(photo.id))].slice(0, limit);
}

/** The draft `held` in the form again, above what was started `since`. */
export function broughtBack(held: JournalDraft, since: JournalDraft): JournalDraft {
	if (!isWorthUndo(since)) return held;
	const [title, sinceTitle] = [held.title.trim(), since.title.trim()];
	const headsItsText = title !== '' && sinceTitle !== '' && sinceTitle !== title;
	const sinceText = headsItsText ? `${sinceTitle}\n${since.body}` : since.body;
	const known = new Set(held.linking.map((photo) => photo.id));
	return {
		title: held.title || since.title,
		body: [held.body, sinceText].filter((text) => text.trim() !== '').join('\n\n'),
		day: held.day ?? since.day,
		// Never shown to more people than either was meant for.
		visibility: since.visibility === 'private' ? 'private' : held.visibility,
		files: [...held.files, ...since.files],
		linking: [...held.linking, ...since.linking.filter((photo) => !known.has(photo.id))]
	};
}
