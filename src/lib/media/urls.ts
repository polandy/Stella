/** The full-size image. */
export function mediaUrl(photoId: string): string {
	return `/media/${photoId}`;
}

/** The thumbnail, as avatars and previews load it. */
export function thumbnailUrl(photoId: string): string {
	return `${mediaUrl(photoId)}?thumb`;
}

/** A group photo's 1600 px view (docs/dev/02 §2.4.2); any other photo answers with its full picture. */
export function viewUrl(photoId: string): string {
	return `${mediaUrl(photoId)}?view`;
}
