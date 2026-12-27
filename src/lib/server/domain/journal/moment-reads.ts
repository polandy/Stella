import type { Viewer } from '../../access/visibility';
import type { EntryImmichPhotoReads } from '../immich/entry-immich-photos';
import type { JournalPhotoReads } from '../media/journal-photos';
import type { JournalRepository } from './journal-port';

/** The moments a sentence may change, and what keeps one from being taken off (docs/dev/02 §2.28.16). */
export interface MomentReads {
	journal: Pick<JournalRepository, 'listForContactVisibleTo'>;
	photos: Pick<JournalPhotoReads, 'listJournalPhotosOfEntries'>;
	immichPhotos: Pick<EntryImmichPhotoReads, 'listOfEntries'>;
}

/** Which of the person's entries hold a photo, uploaded or from Immich. */
export async function entriesWithPhotos(
	{ photos, immichPhotos }: Pick<MomentReads, 'photos' | 'immichPhotos'>,
	viewer: Viewer,
	contactId: string,
	entryIds: readonly string[]
): Promise<ReadonlySet<string>> {
	if (entryIds.length === 0) return new Set();
	const held = await Promise.all([
		photos.listJournalPhotosOfEntries(viewer, contactId, entryIds),
		immichPhotos.listOfEntries(viewer, contactId, entryIds)
	]);
	return new Set(held.flat().map(({ journalEntryId }) => journalEntryId));
}
