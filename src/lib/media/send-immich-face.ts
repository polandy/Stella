import { cropRect, initialCrop } from './crop';
import { sendImmichPhoto } from './send-immich-photo';

// The face is fetched via the signed proxy, cut and re-encoded, then posted with its token, accepted only while the person is linked to that face.

/** Keep the face behind `faceUrl` as the person's photo; throws when it was not stored. */
export async function sendImmichFace(contactId: string, faceUrl: string): Promise<void> {
	const answer = await fetch(faceUrl);
	if (!answer.ok) throw new Error(`The face could not be read (${answer.status}).`);
	const picture = await answer.blob();
	const bitmap = await createImageBitmap(picture);
	const size = { width: bitmap.width, height: bitmap.height };
	bitmap.close();
	await sendImmichPhoto(contactId, faceUrl, picture, cropRect(size, initialCrop(size)));
}
