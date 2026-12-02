import type { CropRect } from './crop';
import { encodeJpeg } from './encode-jpeg';
import { readCaptureDate } from './process-image';
import { turnPlan, type QuarterTurns } from './turn';

// Canvas re-encoding drops all EXIF/GPS (privacy) and keeps uploads small with no server image library; only the capture date is read first.

const AVATAR_SIZE = 512;
/** Larger, so a cut stays sharp as a photo in the person's gallery. */
export const CUT_SIZE = 1024;
const THUMB_SIZE = 128;
const QUALITY = 0.85;

export interface ProcessedAvatar {
	image: Blob;
	thumb: Blob;
	width: number;
	height: number;
	/** When it was taken, as its EXIF said; null when it said nothing usable. */
	takenAt: string | null;
}

/** The picture turned as the cropper showed it; the bitmap itself when it was not turned. */
function turnedSource(bitmap: ImageBitmap, turns: QuarterTurns): CanvasImageSource {
	if (turns === 0) return bitmap;
	const plan = turnPlan({ width: bitmap.width, height: bitmap.height }, turns);
	const canvas = document.createElement('canvas');
	canvas.width = plan.canvas.width;
	canvas.height = plan.canvas.height;
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('Canvas is not available.');
	ctx.translate(plan.dx, plan.dy);
	ctx.rotate(plan.angle);
	ctx.drawImage(bitmap, 0, 0);
	return canvas;
}

function toSquareJpeg(
	bitmap: CanvasImageSource,
	size: number,
	sx: number,
	sy: number,
	crop: number
): Blob {
	const canvas = document.createElement('canvas');
	canvas.width = size;
	canvas.height = size;
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('Canvas is not available.');
	ctx.imageSmoothingQuality = 'high';
	ctx.drawImage(bitmap, sx, sy, crop, crop, 0, 0, size, size);
	return encodeJpeg(canvas, QUALITY);
}

/** `crop` is in pixels after EXIF orientation and the cropper's `turns`, the space the cropper measures. */
export async function processAvatar(
	file: Blob,
	crop: CropRect,
	size = AVATAR_SIZE,
	turns: QuarterTurns = 0
): Promise<ProcessedAvatar> {
	const takenAt = await readCaptureDate(file);
	const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
	try {
		const source = turnedSource(bitmap, turns);
		const image = toSquareJpeg(source, size, crop.x, crop.y, crop.size);
		const thumb = toSquareJpeg(source, THUMB_SIZE, crop.x, crop.y, crop.size);
		return { image, thumb, width: size, height: size, takenAt };
	} finally {
		bitmap.close();
	}
}
