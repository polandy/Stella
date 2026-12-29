import type { CropRect } from '../../../media/crop';
import { TranslatableError } from '../../../i18n/translatable';
import { phrase, type Phrase } from '../../../i18n/phrase';
import type { Remover, Viewer } from '../../access/visibility';
import type { ActivityOf } from '../activity/activity';
import type { RemovableRecord } from '../activity/removal';
import type { Clock } from '../../clock';
import type { IdGenerator } from '../../id';
import { isPlausibleTakenAt, isTakenAt } from '../../../media/taken-at';

// Images are processed in the browser, so the server needs no native image dependency; it only validates and stores the bytes (docs/dev/02 §2.14).

export type ImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

export const AVATAR_MAX_BYTES = 3_000_000; // generous cap for a ~512px processed avatar
export const THUMB_MAX_BYTES = 400_000;

/** The file ending each type is stored under. */
export const IMAGE_EXT: Record<ImageMime, string> = {
	'image/jpeg': 'jpg',
	'image/png': 'png',
	'image/webp': 'webp'
};

/** Identify an image purely from its magic bytes — never trust a client-declared type. */
export function sniffImageMime(bytes: Uint8Array): ImageMime | null {
	if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
		return 'image/jpeg';
	}
	if (
		bytes.length >= 8 &&
		bytes[0] === 0x89 &&
		bytes[1] === 0x50 &&
		bytes[2] === 0x4e &&
		bytes[3] === 0x47
	) {
		return 'image/png';
	}
	if (
		bytes.length >= 12 &&
		bytes[0] === 0x52 &&
		bytes[1] === 0x49 &&
		bytes[2] === 0x46 &&
		bytes[3] === 0x46 && // RIFF
		bytes[8] === 0x57 &&
		bytes[9] === 0x45 &&
		bytes[10] === 0x42 &&
		bytes[11] === 0x50 // WEBP
	) {
		return 'image/webp';
	}
	return null;
}

/** Whether a stored type is one of the three we serve; the allowlist `sniffImageMime` writes. */
export function isImageMime(mime: string): mime is ImageMime {
	return Object.hasOwn(IMAGE_EXT, mime);
}

export class InvalidAvatarError extends TranslatableError {
	constructor(message: Phrase) {
		super(message, 'InvalidAvatarError');
	}
}

export interface AvatarUpload {
	image: Uint8Array;
	thumb: Uint8Array;
	width: number;
	height: number;
	/** When the picture was taken, read from its EXIF in the browser; absent when it said nothing. */
	takenAt?: string | null;
}

/** The stored capture date, null when none; one that does not read or cannot be real is refused, as the phone drops it before sending, so it was not sent by Stella's pages. */
export function storedTakenAt(
	takenAt: string | null | undefined,
	nowMs: number,
	refuse: (message: Phrase) => Error
): string | null {
	if (takenAt === undefined || takenAt === null) return null;
	if (!isTakenAt(takenAt) || !isPlausibleTakenAt(takenAt, nowMs))
		throw refuse(phrase('errors.image.takenAt'));
	return takenAt;
}

/** Validate an avatar upload and return its true (sniffed) mime; throws InvalidAvatarError. */
export function validateAvatarUpload(upload: AvatarUpload): ImageMime {
	if (upload.image.byteLength === 0) throw new InvalidAvatarError(phrase('errors.image.empty'));
	if (upload.image.byteLength > AVATAR_MAX_BYTES)
		throw new InvalidAvatarError(phrase('errors.image.tooLarge'));
	if (upload.thumb.byteLength === 0)
		throw new InvalidAvatarError(phrase('errors.image.thumbEmpty'));
	if (upload.thumb.byteLength > THUMB_MAX_BYTES)
		throw new InvalidAvatarError(phrase('errors.image.thumbTooLarge'));

	const mime = sniffImageMime(upload.image);
	if (!mime) throw new InvalidAvatarError(phrase('errors.image.unsupportedFormat'));
	if (sniffImageMime(upload.thumb) !== mime)
		throw new InvalidAvatarError(phrase('errors.image.formatMismatch'));
	if (
		!Number.isInteger(upload.width) ||
		!Number.isInteger(upload.height) ||
		upload.width <= 0 ||
		upload.height <= 0
	) {
		throw new InvalidAvatarError(phrase('errors.image.dimensions'));
	}
	return mime;
}

export interface StoredPhoto {
	id: string;
	householdId: string;
	contactId: string;
	/** Set when the photo belongs to a journal entry rather than the gallery (§2.20). */
	journalEntryId: string | null;
	createdBy: string;
	visibility: 'shared' | 'private';
	filePath: string;
	thumbPath: string;
	mime: string;
	width: number | null;
	height: number | null;
	sizeBytes: number | null;
	/** When it was taken, as its EXIF said (`../../../image/taken-at`); null when unknown. */
	takenAt: string | null;
	createdAt: number;
}

/** The full picture, a circle photo's 1600 px view (the full picture when it has none), or the thumbnail (docs/dev/02 §2.4.2). */
export type PhotoVariant = 'full' | 'view' | 'thumb';

/** A stored file resolved for serving. */
export interface PhotoFile {
	path: string;
	mime: string;
}

/** One photo in a contact's gallery (docs/dev/02 §2.14), resolved for rendering. */
export interface GalleryPhoto {
	id: string;
	contactId: string;
	caption: string | null;
	visibility: 'shared' | 'private';
	createdBy: string;
	width: number | null;
	height: number | null;
	/** When it was taken, as its EXIF said; null when unknown. Shown and ordered by when known. */
	takenAt: string | null;
	createdAt: number;
	/** Whether this photo is the contact's current avatar, as it is or through its framing. */
	isAvatar: boolean;
	/** The square last chosen to wear this photo as the avatar, if any (see `./framing`). */
	framing: CropRect | null;
	/** When the household pinned it as a favourite (epoch ms); null when it is not one. */
	pinnedAt: number | null;
	/** The group photo this was cut from (docs/dev/02 §2.14); null when it was not, or the viewer cannot see it. */
	cutFrom: { photoId: string; circleId: string; circleName: string } | null;
}

/** The file paths a deleted photo leaves behind, so the bytes can go too. */
export interface DeletedPhotoFiles {
	filePath: string;
	thumbPath: string;
}

/** The photo record's writes; screens read photos through read models of their own (docs/dev/08 §8.3). */
export interface PhotoRepository {
	insert(photo: StoredPhoto): Promise<void>;
	/** Whether a photo with this id is already stored (imports use stable ids). */
	exists(id: string): Promise<boolean>;
	/** Wears a photo of the household on one of its people; any other pair is left alone. */
	setContactAvatar(householdId: string, contactId: string, photoId: string): Promise<void>;
	/** As `setContactAvatar`, but only on a person who wears no avatar yet (imports only add). */
	setContactAvatarIfNone(householdId: string, contactId: string, photoId: string): Promise<void>;
	/** Pins a gallery photo of the household, or unpins it with null. */
	setGalleryPhotoPin(householdId: string, photoId: string, pinnedAt: number | null): Promise<void>;
	/** Change the caption and/or visibility of a photo the author uploaded; false if not theirs. */
	updateOwnGalleryPhoto(input: {
		householdId: string;
		authorId: string;
		photoId: string;
		caption?: string | null;
		visibility?: 'shared' | 'private';
	}): Promise<boolean>;
	/** The gallery photo, when the remover may remove it (`authoredRemovableBy`); else null. */
	findRemovableGalleryPhoto(remover: Remover, photoId: string): Promise<RemovableRecord | null>;
	/** Removes a gallery photo the remover may, checked again here, with its framing, and returns the files, null when it was not theirs; clearing the avatar and `audit` share the transaction, so nobody wears a deleted face. */
	deleteRemovableGalleryPhoto(
		remover: Remover,
		photoId: string,
		audit: ActivityOf<'record.removed'> | null
	): Promise<DeletedPhotoFiles[] | null>;
}

/** Which stored file `/media/[id]` serves (docs/dev/04 §4.6): a read model of its own. */
export interface PhotoFileReads {
	/** A photo's file in one of its sizes, only if the viewer may see it (docs/dev/03 §3.7). */
	getVisiblePhotoFile(
		viewer: Viewer,
		photoId: string,
		variant: PhotoVariant
	): Promise<PhotoFile | null>;
}

/** Byte storage under the media volume; paths returned are what the DB records. */
export interface MediaStore {
	put(key: string, bytes: Uint8Array): Promise<string>;
	read(path: string): Promise<Uint8Array | null>;
	delete(path: string): Promise<void>;
}

/** Media served whole to the browser, streamed rather than read into memory first. */
export interface MediaStreamSource {
	/** The file as a body to stream from, or null when it is gone. */
	open(path: string): Promise<{ body: Blob; size: number } | null>;
}

export interface AvatarDeps {
	photos: Pick<PhotoRepository, 'insert' | 'setContactAvatar'>;
	media: Pick<MediaStore, 'put'>;
	ids: IdGenerator;
	clock: Clock;
}

export interface AvatarUploader {
	userId: string;
	householdId: string;
}

/** Stores and wears a new avatar, the contact already checked visible; avatars are shared so the household recognises the face. Returns the photo id. */
export async function setContactAvatar(
	deps: AvatarDeps,
	uploader: AvatarUploader,
	contactId: string,
	upload: AvatarUpload
): Promise<string> {
	const mime = validateAvatarUpload(upload);
	const takenAt = storedTakenAt(upload.takenAt, deps.clock.now(), (m) => new InvalidAvatarError(m));
	const id = deps.ids.next();
	const ext = IMAGE_EXT[mime];

	const filePath = await deps.media.put(`${id}.${ext}`, upload.image);
	const thumbPath = await deps.media.put(`${id}_thumb.${ext}`, upload.thumb);

	await deps.photos.insert({
		id,
		householdId: uploader.householdId,
		contactId,
		journalEntryId: null,
		createdBy: uploader.userId,
		visibility: 'shared',
		filePath,
		thumbPath,
		mime,
		width: upload.width,
		height: upload.height,
		sizeBytes: upload.image.byteLength,
		takenAt,
		createdAt: deps.clock.now()
	});
	await deps.photos.setContactAvatar(uploader.householdId, contactId, id);
	return id;
}
