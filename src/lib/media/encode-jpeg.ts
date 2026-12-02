import { DataUrlError, decodeDataUrl } from './data-url';

// Synchronous `toDataURL` on purpose: Chromium runs `toBlob` as an idle task that delayed saves by seconds on a busy page and made e2e flaky.

const JPEG = 'image/jpeg';

/** The JPEG a canvas's `toDataURL('image/jpeg')` returned, as a Blob; fails loud on anything else. */
export function jpegFromDataUrl(dataUrl: string): Blob {
	// An empty canvas answers `data:,`, which `decodeDataUrl` refuses on its own.
	const { bytes, mime } = decodeDataUrl(dataUrl);
	// A browser that cannot write JPEG silently writes PNG instead.
	if (mime !== JPEG) throw new DataUrlError(`The canvas was encoded as ${mime}, not as JPEG.`);
	return new Blob([bytes], { type: JPEG });
}

/** The canvas as a JPEG at `quality` (0–1). Browser-only. */
export function encodeJpeg(canvas: HTMLCanvasElement, quality: number): Blob {
	return jpegFromDataUrl(canvas.toDataURL(JPEG, quality));
}
