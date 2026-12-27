import {
	canRemoveAuthored,
	type ContactAccess,
	type Remover
} from '#lib/server/access/visibility.js';
import { extractMentionIds } from '#lib/mentions/mentions.js';
import { hashtagsIn, journalTagHref, tagKey } from '#lib/hashtags/hashtags.js';
import type { KnownTag } from '#lib/hashtags/picker.js';
import type { JournalEntry } from '#lib/server/domain/journal/journal.js';
import type { JournalPhotoRef } from '#lib/server/domain/media/journal-photos.js';
import type { EntryImmichPhoto } from '#lib/immich/library.js';
import { renderMarkdownWithMentions } from '#lib/server/domain/notes/markdown.js';
import { firstName } from '#lib/story/author.js';
import type { OwnMoment } from '#lib/story/same-day.js';
import { faceLookup, subjectFacesOf, type SubjectFace } from '#lib/story/subjects.js';

// Plain data so it is tested without a request (docs/dev/08 §8.5).

export interface JournalViewInput {
	remover: Remover;
	contactId: string;
	/** The person the journal is of; a private one is no place for an admin to remove from. */
	person: ContactAccess;
	entries: readonly JournalEntry[];
	/** The visible photos on the contact, oldest first. */
	photos: readonly JournalPhotoRef[];
	/** The Immich photos the entries refer to, by entry (docs/dev/04 ADR-132). */
	immichPhotos: ReadonlyMap<string, EntryImmichPhoto[]>;
	/** The people the entries are about or mention that the viewer may see, archived ones included. */
	names: readonly SubjectFace[];
	/** Who wrote an entry, by member id; null for someone no longer in the household. */
	nameOfAuthor: (userId: string) => string | null;
	/** The keys of the tags an entry must all carry (`?tag=`, once each); empty for every entry. */
	tags: readonly string[];
}

/** The tags `?tag=` asks for, each once in the order chosen, named as the household spells them. */
export function activeTagsFor(
	asked: readonly string[],
	known: readonly KnownTag[]
): { key: string; name: string }[] {
	const active = new Map<string, string>();
	for (const raw of asked) {
		const tag = raw.trim();
		const key = tag && tagKey(tag);
		if (key && !active.has(key)) active.set(key, known.find((k) => k.key === key)?.name ?? tag);
	}
	return [...active].map(([key, name]) => ({ key, name }));
}

/** The viewer's moments about this person alone, whatever the tag filter shows (docs/dev/02 §2.20). */
export function ownMomentsAlone(
	entries: readonly JournalEntry[],
	viewerId: string,
	contactId: string
): OwnMoment[] {
	return entries
		.filter(
			(e) => e.createdBy === viewerId && e.subjectIds.length === 1 && e.subjectIds[0] === contactId
		)
		.map((e) => ({ id: e.id, day: e.entryDate, visibility: e.visibility }));
}

/** Each entry rendered for the page, with only what its reader may have. */
export function journalEntriesFor({
	remover,
	contactId,
	person,
	entries,
	photos,
	immichPhotos,
	names,
	nameOfAuthor,
	tags
}: JournalViewInput) {
	const viewerId = remover.id;
	// Group visible photo ids by their entry so each entry renders its own gallery.
	const photosByEntry = new Map<string, string[]>();
	for (const p of photos) {
		const list = photosByEntry.get(p.journalEntryId) ?? [];
		list.push(p.id);
		photosByEntry.set(p.journalEntryId, list);
	}

	// Scoped to what the viewer may see, archived people included, as a mention already written still names them (docs/dev/02 §2.2).
	const nameById = new Map(names.map((c) => [c.id, c.displayName]));
	const nameOf = (id: string) => nameById.get(id) ?? null;
	const faceOf = faceLookup(names);

	// An entry carries a tag when its text does — the same reading that filed it (docs/dev/02 §2.20.2).
	const keys = tags.map(tagKey);
	const shown = entries.filter((e) => {
		const carried = new Set(hashtagsIn(e.body).map(tagKey));
		return keys.every((key) => carried.has(key));
	});
	const tagHref = journalTagHref(contactId);

	// Rendered server-side; the output is already safe (docs/dev/02 §2.5, §2.20.1, §2.20.2).
	return shown.map((e) => ({
		id: e.id,
		entryDate: e.entryDate,
		title: e.title,
		bodyHtml: renderMarkdownWithMentions(e.body, nameOf, { tagHref }),
		// The stored body keeps whom each token names, the subject included; only an author edits an entry, so only their own carry it.
		bodyForEdit: e.createdBy === viewerId ? e.body : null,
		mentionNames: Object.fromEntries(
			extractMentionIds(e.body).flatMap((id) => (nameById.has(id) ? [[id, nameById.get(id)!]] : []))
		),
		visibility: e.visibility,
		mine: e.createdBy === viewerId,
		removable: canRemoveAuthored(remover, {
			ownerId: e.createdBy,
			visibility: e.visibility,
			contact: person
		}),
		// Who wrote each entry, named the same way the story names it (docs/dev/02 §2.23).
		author: e.createdBy === viewerId ? null : firstName(nameOfAuthor(e.createdBy)),
		photos: photosByEntry.get(e.id) ?? [],
		immichPhotos: immichPhotos.get(e.id) ?? [],
		subjects: subjectFacesOf(e.subjectIds, faceOf),
		updatedAt: e.updatedAt
	}));
}
