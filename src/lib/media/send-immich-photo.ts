import { immichMediaToken } from '../immich/media-url';
import { submitAction } from '../undo/submit-action';
import type { CropRect } from './crop';
import { processAvatar } from './process-avatar';
import type { QuarterTurns } from './turn';

// Re-encoded so only pixels leave the browser; the server dates it by the signed token, not the preview's EXIF; it goes now or fails, never kept.

/** Render `crop` of `picture` and keep it as the person's photo; throws when it was not stored. */
export async function sendImmichPhoto(
	contactId: string,
	previewUrl: string,
	picture: Blob,
	crop: CropRect,
	turns: QuarterTurns = 0
): Promise<void> {
	const token = immichMediaToken(previewUrl);
	if (token === null) throw new Error('Not a picture from Stella’s Immich proxy.');
	const { image, thumb, width, height } = await processAvatar(picture, crop, undefined, turns);
	const body = new FormData();
	body.append('token', token);
	body.append('image', image, 'avatar.jpg');
	body.append('thumb', thumb, 'thumb.jpg');
	body.append('width', String(width));
	body.append('height', String(height));
	await submitAction(fetch, `/contacts/${encodeURIComponent(contactId)}?/useImmichPhoto`, body, {
		keepalive: false
	});
}
