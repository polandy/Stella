import type { Logger } from '../../log/logger';
import { deleteLeftFiles } from '../left-files';
import { TranslatableError } from '../../../i18n/translatable';
import { phrase } from '../../../i18n/phrase';
import type { Remover, Viewer, Visibility } from '../../access/visibility';
import type { Clock } from '../../clock';
import type { IdGenerator } from '../../id';
import { removalAudit } from '../activity/removal';
import type { GalleryPhoto, MediaStore, PhotoRepository } from './avatars';
import { orderGallery } from './gallery-order';

// Editing is the uploader's alone; removing is the uploader's or an admin's on a shared photo (docs/dev/03 §3.7).

/** Longest caption accepted; a caption is a line under a photo, not a note. */
export const CAPTION_MAX_LENGTH = 280;

export class CaptionTooLongError extends TranslatableError {
	constructor() {
		super(phrase('errors.caption.tooLong', { max: CAPTION_MAX_LENGTH }), 'CaptionTooLongError');
	}
}

/** The gallery as a person page reads it: a read model of the photo table (docs/dev/08 §8.3). */
export interface GalleryPhotoReads {
	/** Gallery photos on a contact the viewer may see, newest taken-or-added first (docs/dev/02 §2.14). */
	listGalleryPhotos(viewer: Viewer, contactId: string): Promise<GalleryPhoto[]>;
	/** One gallery photo, only if it belongs to that contact and the viewer may see it. */
	findVisibleGalleryPhoto(
		viewer: Viewer,
		contactId: string,
		photoId: string
	): Promise<GalleryPhoto | null>;
}

export interface GalleryDeps {
	gallery: GalleryPhotoReads;
	photos: Pick<
		PhotoRepository,
		| 'setGalleryPhotoPin'
		| 'updateOwnGalleryPhoto'
		| 'findRemovableGalleryPhoto'
		| 'deleteRemovableGalleryPhoto'
	>;
	media: Pick<MediaStore, 'delete'>;
	ids: IdGenerator;
	clock: Clock;
	log: Pick<Logger, 'error'>;
}

/** The gallery photos of a contact that this viewer may see: favourites first, then newest first. */
export async function listGallery(
	deps: Pick<GalleryDeps, 'gallery'>,
	viewer: Viewer,
	contactId: string
): Promise<GalleryPhoto[]> {
	return orderGallery(await deps.gallery.listGalleryPhotos(viewer, contactId));
}

/** Pins or unpins a favourite; a pin is the household's and re-pinning keeps the first; false when the viewer cannot see the photo, the same answer whether or not it exists. */
export async function pinGalleryPhoto(
	deps: Pick<GalleryDeps, 'gallery' | 'photos' | 'clock'>,
	viewer: Viewer,
	input: { contactId: string; photoId: string; pinned: boolean }
): Promise<boolean> {
	const photo = await deps.gallery.findVisibleGalleryPhoto(viewer, input.contactId, input.photoId);
	if (!photo) return false;
	if (input.pinned === (photo.pinnedAt !== null)) return true;
	await deps.photos.setGalleryPhotoPin(
		viewer.householdId,
		photo.id,
		input.pinned ? deps.clock.now() : null
	);
	return true;
}

/** Captions a photo, blank clears it; false when not the caller's, as a caption belongs to whoever added the photo. */
export async function captionGalleryPhoto(
	deps: Pick<GalleryDeps, 'photos'>,
	viewer: Viewer,
	photoId: string,
	caption: string
): Promise<boolean> {
	const trimmed = caption.trim();
	if (trimmed.length > CAPTION_MAX_LENGTH) throw new CaptionTooLongError();
	return deps.photos.updateOwnGalleryPhoto({
		householdId: viewer.householdId,
		authorId: viewer.id,
		photoId,
		caption: trimmed.length === 0 ? null : trimmed
	});
}

/** Move a photo between shared and private. Only its uploader can. */
export async function setGalleryPhotoVisibility(
	deps: Pick<GalleryDeps, 'photos'>,
	viewer: Viewer,
	photoId: string,
	visibility: Visibility
): Promise<boolean> {
	return deps.photos.updateOwnGalleryPhoto({
		householdId: viewer.householdId,
		authorId: viewer.id,
		photoId,
		visibility
	});
}

/** Deletes a photo and its files (uploader, or admin on a shared one), row first, the harmless direction of a failure; another's removal is told to the household. */
export async function removeGalleryPhoto(
	deps: Pick<GalleryDeps, 'photos' | 'media' | 'log' | 'ids' | 'clock'>,
	remover: Remover,
	photoId: string
): Promise<boolean> {
	const found = await deps.photos.findRemovableGalleryPhoto(remover, photoId);
	if (!found) return false;
	const audit = removalAudit(deps, remover, 'photo', found);
	const removed = await deps.photos.deleteRemovableGalleryPhoto(remover, photoId, audit);
	if (!removed) return false;
	await deleteLeftFiles(
		deps,
		removed.flatMap((files) => [files.filePath, files.thumbPath])
	);
	return true;
}
