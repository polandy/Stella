import type { Logger } from '../../log/logger';
import { deleteLeftFiles } from '../left-files';
import type { CropRect } from '../../../media/crop';
import { phrase } from '../../../i18n/phrase';
import type { Viewer } from '../../access/visibility';
import type { Clock } from '../../clock';
import type { IdGenerator } from '../../id';
import {
	InvalidAvatarError,
	validateAvatarUpload,
	type AvatarUpload,
	type DeletedPhotoFiles,
	type ImageMime,
	type MediaStore,
	type StoredPhoto
} from './avatars';
import type { GalleryPhotoReads } from './gallery';

// The square lives on a framing with its own id, so a new square gets a new address and media can stay cached as immutable.

const EXT: Record<ImageMime, string> = {
	'image/jpeg': 'jpg',
	'image/png': 'png',
	'image/webp': 'webp'
};

/** A framing as stored: a photo row that belongs to another photo and carries its square. */
// A framing carries no capture date: it is never listed, and a cut that becomes its own photo takes its group photo's.
export interface StoredFraming extends Omit<StoredPhoto, 'takenAt'> {
	framingOf: string;
	crop: CropRect;
}

/** A photo's framing as it is written; the photo it frames is read through `GalleryPhotoReads`. */
export interface FramingRepository {
	/** In one transaction: replaces the photo's framing and wears it; returns the replaced files. */
	replaceFraming(framing: StoredFraming): Promise<DeletedPhotoFiles[]>;
}

/** Ports for `frameAsAvatar` (docs/dev/08 §8.3). */
export interface FramingDeps {
	/** The photo to frame, found only on that person and only when the viewer may see it. */
	gallery: Pick<GalleryPhotoReads, 'findVisibleGalleryPhoto'>;
	framings: FramingRepository;
	media: Pick<MediaStore, 'put' | 'delete'>;
	ids: IdGenerator;
	clock: Clock;
	log: Pick<Logger, 'error'>;
}

/** One request to wear a gallery photo through a chosen square. */
export interface FrameAsAvatarInput {
	contactId: string;
	photoId: string;
	/** The square, in the full-size picture's pixels. */
	crop: CropRect;
	/** The square rendered by the browser, as for any avatar. */
	upload: AvatarUpload;
}

/** A square that is a real square and lies inside the picture (when its size is on record). */
export function assertCropInside(
	crop: CropRect,
	picture: { width: number | null; height: number | null }
): void {
	const numbers = [crop.x, crop.y, crop.size];
	const inside =
		numbers.every(Number.isFinite) &&
		crop.x >= 0 &&
		crop.y >= 0 &&
		crop.size > 0 &&
		(picture.width === null || crop.x + crop.size <= picture.width) &&
		(picture.height === null || crop.y + crop.size <= picture.height);
	if (!inside) throw new InvalidAvatarError(phrase('errors.image.cropOutside'));
}

/** Frames and wears a gallery photo; false when the viewer cannot see it, so a guessed id neither borrows a face nor confirms a private photo; throws InvalidAvatarError for a bad square or bytes. */
export async function frameAsAvatar(
	deps: FramingDeps,
	viewer: Viewer,
	input: FrameAsAvatarInput
): Promise<boolean> {
	const source = await deps.gallery.findVisibleGalleryPhoto(viewer, input.contactId, input.photoId);
	if (!source) return false;
	assertCropInside(input.crop, source);
	const mime = validateAvatarUpload(input.upload);

	const id = deps.ids.next();
	const ext = EXT[mime];
	const filePath = await deps.media.put(`${id}.${ext}`, input.upload.image);
	const thumbPath = await deps.media.put(`${id}_thumb.${ext}`, input.upload.thumb);

	const replaced = await deps.framings.replaceFraming({
		id,
		householdId: viewer.householdId,
		contactId: input.contactId,
		journalEntryId: null,
		framingOf: source.id,
		crop: input.crop,
		// A framing is seen by exactly who sees its photo, whoever chose the square.
		createdBy: source.createdBy,
		visibility: source.visibility,
		filePath,
		thumbPath,
		mime,
		width: input.upload.width,
		height: input.upload.height,
		sizeBytes: input.upload.image.byteLength,
		createdAt: deps.clock.now()
	});
	await deleteLeftFiles(
		deps,
		replaced.flatMap((files) => [files.filePath, files.thumbPath])
	);
	return true;
}
