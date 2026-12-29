import { encodeJpeg } from './encode-jpeg';
import { readExifCaptureDate } from './exif-date';
import {
	groupPhotoRenditions,
	photoRenditions,
	stockPictureRenditions,
	type Renditions,
	type PixelSize
} from './renditions';
import { isPlausibleTakenAt } from './taken-at';

// No crop: fits the sizes `./renditions` decides; canvas re-encoding drops all EXIF/GPS (privacy), and only the capture date is read first.

/** The APP1 segment is at the start, at most 64 KiB, behind a JFIF segment or two. */
const EXIF_HEAD_BYTES = 256 * 1024;

/** From EXIF; null when absent or impossible (an unset camera clock), so an upload never fails over it. */
export async function readCaptureDate(file: Blob): Promise<string | null> {
	const head = new Uint8Array(await file.slice(0, EXIF_HEAD_BYTES).arrayBuffer());
	const takenAt = readExifCaptureDate(head);
	return takenAt !== null && isPlausibleTakenAt(takenAt, Date.now()) ? takenAt : null;
}

const QUALITY = 0.82;

export interface ProcessedImage {
	image: Blob;
	thumb: Blob;
	/** A group photo's 1600 px view; absent when the full picture is no larger. */
	view?: Blob;
	width: number;
	height: number;
	/** When it was taken, as its EXIF said (`./taken-at`); null when it said nothing usable. */
	takenAt: string | null;
}

function toJpeg(bitmap: ImageBitmap, size: PixelSize): Blob {
	const canvas = document.createElement('canvas');
	canvas.width = size.width;
	canvas.height = size.height;
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('Canvas is not available.');
	ctx.imageSmoothingQuality = 'high';
	ctx.drawImage(bitmap, 0, 0, size.width, size.height);
	return encodeJpeg(canvas, QUALITY);
}

async function render(
	file: Blob,
	sizes: (original: PixelSize) => Renditions
): Promise<ProcessedImage> {
	const takenAt = await readCaptureDate(file);
	const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
	try {
		const { full, view, thumb } = sizes({ width: bitmap.width, height: bitmap.height });
		const image = toJpeg(bitmap, full);
		const thumbBlob = toJpeg(bitmap, thumb);
		const viewBlob = view ? toJpeg(bitmap, view) : null;
		return {
			image,
			thumb: thumbBlob,
			...(viewBlob ? { view: viewBlob } : {}),
			width: full.width,
			height: full.height,
			takenAt
		};
	} finally {
		bitmap.close();
	}
}

/** Takes any `Blob`: a Monica import fetches its pictures back from the server (docs/dev/02 §2.16). */
export function processImage(file: Blob): Promise<ProcessedImage> {
	return render(file, photoRenditions);
}

/** A stock item's small picture; no capture date goes with it. */
// untested: Bun has no canvas; e2e/gift-stock-picture.spec.ts drives it
export async function processStockPicture(file: Blob): Promise<ProcessedImage> {
	return { ...(await render(file, stockPictureRenditions)), takenAt: null };
}

/** A circle's group photo: kept up to 4096 px so faces can be cut from it, with a 1600 px view. */
export function processGroupPhoto(file: Blob): Promise<ProcessedImage> {
	return render(file, groupPhotoRenditions);
}
