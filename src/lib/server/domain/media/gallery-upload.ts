import type { Visibility } from '../../access/visibility';
import type { Clock } from '../../clock';
import type { IdGenerator } from '../../id';
import type { ImageMime, MediaStore, PhotoRepository } from './avatars';
import { validateImageUpload, validateTakenAt, type ImageUpload } from './journal-photos';

// Validated like a journal photo, but it belongs to no entry and carries its own visibility (docs/dev/02 §2.14).

const EXT: Record<ImageMime, string> = {
	'image/jpeg': 'jpg',
	'image/png': 'png',
	'image/webp': 'webp'
};

export interface GalleryUploadDeps {
	photos: Pick<PhotoRepository, 'insert'>;
	media: Pick<MediaStore, 'put'>;
	ids: IdGenerator;
	clock: Clock;
}

export interface GalleryUploader {
	userId: string;
	householdId: string;
}

export interface AddGalleryPhotoInput {
	contactId: string;
	visibility: Visibility;
	upload: ImageUpload;
}

/** Validates and stores one gallery photo; the caller has checked the contact is visible. Returns the photo id. */
export async function addGalleryPhoto(
	deps: GalleryUploadDeps,
	uploader: GalleryUploader,
	input: AddGalleryPhotoInput
): Promise<string> {
	const mime = validateImageUpload(input.upload);
	const takenAt = validateTakenAt(input.upload, deps.clock.now());
	const id = deps.ids.next();
	const ext = EXT[mime];

	const filePath = await deps.media.put(`${id}.${ext}`, input.upload.image);
	const thumbPath = await deps.media.put(`${id}_thumb.${ext}`, input.upload.thumb);

	await deps.photos.insert({
		id,
		householdId: uploader.householdId,
		contactId: input.contactId,
		journalEntryId: null,
		createdBy: uploader.userId,
		visibility: input.visibility,
		filePath,
		thumbPath,
		mime,
		width: input.upload.width,
		height: input.upload.height,
		sizeBytes: input.upload.image.byteLength,
		takenAt,
		createdAt: deps.clock.now()
	});
	return id;
}
