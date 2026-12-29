// A group photo is kept up to 4096 px so a face can be cut, with a 1600 px view for grid and lightbox; nothing is ever enlarged.

export interface PixelSize {
	width: number;
	height: number;
}

/** The sizes one picture is stored at; `view` is null when the full picture is already that small. */
export interface Renditions {
	full: PixelSize;
	view: PixelSize | null;
	thumb: PixelSize;
}

/** The longest edge a person's or journal photo is kept at, and a group photo's view. */
const PHOTO_EDGE = 1600;
/** The longest edge a group photo is kept at. */
const GROUP_PHOTO_EDGE = 4096;
/** The longest edge of every thumbnail. */
const THUMB_EDGE = 480;

/** `size` fitted within `edge` on its longest side, never enlarged. */
export function fit(size: PixelSize, edge: number): PixelSize {
	const scale = Math.min(1, edge / Math.max(size.width, size.height));
	return {
		width: Math.max(1, Math.round(size.width * scale)),
		height: Math.max(1, Math.round(size.height * scale))
	};
}

/** A person's or journal photo: 1600 px and a thumbnail. */
export function photoRenditions(original: PixelSize): Renditions {
	return { full: fit(original, PHOTO_EDGE), view: null, thumb: fit(original, THUMB_EDGE) };
}

/** A group photo: up to 4096 px, a 1600 px view when that is smaller, and a thumbnail. */
export function groupPhotoRenditions(original: PixelSize): Renditions {
	const full = fit(original, GROUP_PHOTO_EDGE);
	const view = Math.max(full.width, full.height) > PHOTO_EDGE ? fit(original, PHOTO_EDGE) : null;
	return { full, view, thumb: fit(original, THUMB_EDGE) };
}

/** The longest edge of a stock item's picture, its only size. */
const STOCK_PICTURE_EDGE = 320;

/** A stock item's picture: one small size, to recognise it by. */
export function stockPictureRenditions(original: PixelSize): Renditions {
	const size = fit(original, STOCK_PICTURE_EDGE);
	return { full: size, view: null, thumb: size };
}
