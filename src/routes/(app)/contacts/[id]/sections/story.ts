import { faceLookup } from '#lib/story/subjects.js';
import { immichPhotosOfEntries } from '#lib/server/domain/immich/entry-immich-photos.js';
import type { AppServices } from '#lib/server/services/app-services.js';
import { noteView, peopleNamedIn } from '../person-view';
import { entryIdsOf, photosByEntry, toStoryItem } from '../story-view';
import type { SectionInput } from './input';

/** What happened with them: the story's first page and their touchpoints. */
export async function storySection(
	{ read, ctx, person, viewer, remover, contact }: SectionInput,
	{ media, immich }: Pick<AppServices, 'media' | 'immich'>
) {
	// Only the photos of the entries on the story's first page; later pages bring their own.
	const storyEntryIds = entryIdsOf(read.storyPage.items);
	const [journalPhotos, immichPhotosByEntry] = await Promise.all([
		media.journalPhotos.listJournalPhotosOfEntries(viewer, contact.id, storyEntryIds),
		immichPhotosOfEntries(
			{ reads: media.entryImmichPhotos, signer: immich?.signer ?? null },
			viewer,
			contact.id,
			storyEntryIds
		)
	]);
	const storyContext = {
		...ctx,
		remover,
		person,
		photosByEntry: photosByEntry(journalPhotos),
		immichPhotosByEntry,
		faceOf: faceLookup(peopleNamedIn(read.family.graph))
	};
	return {
		story: {
			items: read.storyPage.items.map((item) => toStoryItem(item, storyContext)),
			nextCursor: read.storyPage.nextCursor
		},
		// Of the touchpoints *this viewer* sees, so a private one never shows here.
		lastContactedAt: read.lastContactedAt,
		notes: read.notes.map((note) => noteView(note, ctx, remover, person))
	};
}
