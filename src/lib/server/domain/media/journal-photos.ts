import { TranslatableError } from '../../../i18n/translatable';
import { phrase, type Phrase } from '../../../i18n/phrase';
import type { Viewer, Visibility } from '../../access/visibility';
import type { Clock } from '../../clock';
import type { IdGenerator } from '../../id';
import {
	sniffImageMime,
	storedTakenAt,
	type ImageMime,
	type MediaStore,
	type PhotoRepository
} from './avatars';

// A journal photo inherits its entry's visibility, so a private entry's photos stay private (docs/dev/02 §2.20).

// Journal photos are full-frame (not tiny avatars), so the caps are more generous.
export const JOURNAL_IMAGE_MAX_BYTES = 6_000_000;
export const JOURNAL_THUMB_MAX_BYTES = 900_000;

const EXT: Record<ImageMime, string> = {
	'image/jpeg': 'jpg',
	'image/png': 'png',
	'image/webp': 'webp'
};

export class InvalidImageError extends TranslatableError {
	constructor(message: Phrase) {
		super(message, 'InvalidImageError');
	}
}

export interface ImageUpload {
	image: Uint8Array;
	thumb: Uint8Array;
	width: number;
	height: number;
	/** When the picture was taken, read from its EXIF in the browser; absent when it said nothing. */
	takenAt?: string | null;
}

/** The upload's capture date as stored, or null; throws InvalidImageError when it cannot be real. */
export function validateTakenAt(
	upload: Pick<ImageUpload, 'takenAt'>,
	nowMs: number
): string | null {
	return storedTakenAt(upload.takenAt, nowMs, (message) => new InvalidImageError(message));
}

/** Validates a journal image and returns its sniffed mime, or throws InvalidImageError; a circle photo's full picture has its own cap (`../circles/circle-photos`). */
export function validateImageUpload(
	upload: ImageUpload,
	imageMaxBytes = JOURNAL_IMAGE_MAX_BYTES
): ImageMime {
	if (upload.image.byteLength === 0) throw new InvalidImageError(phrase('errors.image.empty'));
	if (upload.image.byteLength > imageMaxBytes)
		throw new InvalidImageError(phrase('errors.image.tooLarge'));
	if (upload.thumb.byteLength === 0) throw new InvalidImageError(phrase('errors.image.thumbEmpty'));
	if (upload.thumb.byteLength > JOURNAL_THUMB_MAX_BYTES)
		throw new InvalidImageError(phrase('errors.image.thumbTooLarge'));

	const mime = sniffImageMime(upload.image);
	if (!mime) throw new InvalidImageError(phrase('errors.image.unsupportedFormat'));
	if (sniffImageMime(upload.thumb) !== mime)
		throw new InvalidImageError(phrase('errors.image.formatMismatch'));
	if (
		!Number.isInteger(upload.width) ||
		!Number.isInteger(upload.height) ||
		upload.width <= 0 ||
		upload.height <= 0
	) {
		throw new InvalidImageError(phrase('errors.image.dimensions'));
	}
	return mime;
}

/** A journal photo reference resolved for rendering (media id + which entry it belongs to). */
export interface JournalPhotoRef {
	id: string;
	journalEntryId: string;
}

/** The journal photos a story reads: a read model of the photo table (docs/dev/08 §8.3). */
export interface JournalPhotoReads {
	/** Journal photos on a contact the viewer may see, oldest first (docs/dev/02 §2.20). */
	listJournalPhotos(viewer: Viewer, contactId: string): Promise<JournalPhotoRef[]>;
	/** `listJournalPhotos`, cut to these entries — the ones a story page shows. */
	listJournalPhotosOfEntries(
		viewer: Viewer,
		contactId: string,
		entryIds: readonly string[]
	): Promise<JournalPhotoRef[]>;
}

export interface JournalPhotoDeps {
	photos: Pick<PhotoRepository, 'insert'>;
	media: Pick<MediaStore, 'put'>;
	ids: IdGenerator;
	clock: Clock;
}

export interface PhotoUploader {
	userId: string;
	householdId: string;
}

export interface AttachJournalPhotoInput {
	contactId: string;
	journalEntryId: string;
	/** The owning entry's visibility — the photo inherits it. */
	visibility: Visibility;
	upload: ImageUpload;
}

/** Stores a photo on a journal entry, inheriting its visibility; the caller has checked entry and ownership. Returns the photo id. */
export async function attachJournalPhoto(
	deps: JournalPhotoDeps,
	uploader: PhotoUploader,
	input: AttachJournalPhotoInput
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
		journalEntryId: input.journalEntryId,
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
