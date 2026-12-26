import type { Visibility } from '../../../access/visibility';
import type { Clock } from '../../../clock';
import type { MediaStore, PhotoRepository } from '../../media/avatars';
import { validateImageUpload, validateTakenAt, type ImageUpload } from '../../media/journal-photos';

// The dump only names the files; the browser picks and downscales them (no image library on the server), and each lands under the plan's stable photo id, so a retry is a no-op.

export interface ImportedPhotoDeps {
	photos: Pick<PhotoRepository, 'exists' | 'insert' | 'setContactAvatarIfNone'>;
	media: Pick<MediaStore, 'put'>;
	clock: Clock;
}

export interface AttachImportedPhotoInput {
	/** The plan's stable id (`monica:photo:<id>`, `vcard:photo:<id>`). */
	photoId: string;
	contactId: string;
	householdId: string;
	userId: string;
	visibility: Visibility;
	/** Whether Monica used this photo as the contact's avatar. */
	isAvatar: boolean;
	upload: ImageUpload;
}

const EXT: Record<string, string> = {
	'image/jpeg': 'jpg',
	'image/png': 'png',
	'image/webp': 'webp'
};

/** Store one imported photo; returns whether it was stored now or was already there. */
export async function attachImportedPhoto(
	deps: ImportedPhotoDeps,
	input: AttachImportedPhotoInput
): Promise<'stored' | 'already'> {
	const mime = validateImageUpload(input.upload);
	const takenAt = validateTakenAt(input.upload, deps.clock.now());
	if (await deps.photos.exists(input.photoId)) return 'already';
	const ext = EXT[mime]!;
	const filePath = await deps.media.put(`${input.photoId}.${ext}`, input.upload.image);
	const thumbPath = await deps.media.put(`${input.photoId}_thumb.${ext}`, input.upload.thumb);
	await deps.photos.insert({
		id: input.photoId,
		householdId: input.householdId,
		contactId: input.contactId,
		journalEntryId: null,
		createdBy: input.userId,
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
	if (input.isAvatar)
		await deps.photos.setContactAvatarIfNone(input.householdId, input.contactId, input.photoId);
	return 'stored';
}
