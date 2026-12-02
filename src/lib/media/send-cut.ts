import { submitAction } from '../undo/submit-action';
import type { CropRect } from './crop';
import { CUT_SIZE, processAvatar } from './process-avatar';

// A cut is a change, not an addition, so it is never kept on the device for later: it goes now or fails.

/** The full picture a cut is made from: only the cropper loads it (concept §5.3). */
export async function loadFullPicture(url: string): Promise<Blob> {
	const res = await fetch(url);
	if (!res.ok) throw new Error(`The picture did not load (${res.status}).`);
	return res.blob();
}

/** Render `crop` of `picture` and post it to `action` with `fields`; throws when it was not stored. */
export async function sendCut(
	action: string,
	fields: Record<string, string>,
	picture: Blob,
	crop: CropRect
): Promise<void> {
	const { image, thumb, width, height } = await processAvatar(picture, crop, CUT_SIZE);
	const body = new FormData();
	for (const [key, value] of Object.entries(fields)) body.append(key, value);
	body.append('cropX', String(crop.x));
	body.append('cropY', String(crop.y));
	body.append('cropSize', String(crop.size));
	body.append('image', image, 'avatar.jpg');
	body.append('thumb', thumb, 'thumb.jpg');
	body.append('width', String(width));
	body.append('height', String(height));
	// Answered as an action result, not a rendered page: the caller reloads the data it shows.
	await submitAction(fetch, action, body, { keepalive: false });
}
