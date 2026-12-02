import { immichMediaToken } from '../immich/media-url';

// Fetched through the signed proxy and handed on as a file, so it runs the device pipeline (no EXIF or GPS); the server dates it by the signed token, never the browser.

export interface ImmichCopy {
	file: File;
	immichToken: string;
}

/** Fetch the preview behind `previewUrl`; throws when it is not the proxy's or did not come. */
export async function copyImmichPhoto(
	previewUrl: string,
	fetchPreview: (url: string) => Promise<Response> = fetch
): Promise<ImmichCopy> {
	const immichToken = immichMediaToken(previewUrl);
	if (immichToken === null) throw new Error('Not a picture from Stella’s Immich proxy.');
	const response = await fetchPreview(previewUrl);
	if (!response.ok) throw new Error(`The Immich proxy answered ${response.status}.`);
	const blob = await response.blob();
	if (!blob.type.startsWith('image/')) throw new Error('The Immich proxy sent no picture.');
	return { file: new File([blob], 'immich.jpg', { type: blob.type }), immichToken };
}
