import { deleteLeftFiles } from '../left-files';
import { phrase } from '../../../i18n/phrase';
import { IMAGE_EXT, sniffImageMime, type ImageMime, type MediaStore } from '../media/avatars';
import type { ImageUpload } from '../media/journal-photos';
import { InvalidGiftError, type GiftActor } from './gifts';
import { requireVisibleStockItem, StockItemGoneError, type StockDeps } from './stock';

// The one small picture of a stock item (docs/dev/02 §2.25.17): a single file that serves every size, seen by whoever sees the item.

/** The most bytes a stock picture holds. */
export const STOCK_PICTURE_MAX_BYTES = 100_000;

/** The longest edge of a stock picture, in pixels. */
export const STOCK_PICTURE_MAX_EDGE = 320;

/** The picture as stored: one file for every size. */
export interface StockPicture {
	id: string;
	householdId: string;
	stockItemId: string;
	createdBy: string;
	filePath: string;
	mime: ImageMime;
	width: number;
	height: number;
	sizeBytes: number;
	createdAt: number;
}

/** The writes of an item's picture; it is read with its item (`StockRead.photoId`). */
export interface StockPictureStore {
	/** Puts the picture on its item in place of the one there, or keeps that one with `onlyIfNone`; null when the item is gone. `unused` is the file no row names now. */
	put(
		picture: StockPicture,
		onlyIfNone: boolean
	): Promise<{ photoId: string; unused: string | null } | null>;
	/** Takes the item's picture off and returns its file; null without one. */
	remove(householdId: string, stockItemId: string): Promise<string | null>;
}

export interface StockPictureDeps extends StockDeps {
	pictures: StockPictureStore;
	media: Pick<MediaStore, 'put' | 'delete'>;
}

const fits = (edge: number) =>
	Number.isInteger(edge) && edge >= 1 && edge <= STOCK_PICTURE_MAX_EDGE;

function mimeOf({ image, width, height }: ImageUpload): ImageMime {
	const mime = sniffImageMime(image);
	if (!mime || image.byteLength > STOCK_PICTURE_MAX_BYTES || !fits(width) || !fits(height))
		throw new InvalidGiftError(phrase('errors.stock.badPicture'));
	return mime;
}

/** Give an item the member can see its picture, in place of any it has; `onlyIfNone` keeps the one there. Returns the id of the picture it has now. */
export async function setStockPicture(
	deps: StockPictureDeps,
	actor: GiftActor,
	input: { stockItemId: string; upload: ImageUpload; onlyIfNone: boolean }
): Promise<string> {
	const { stockItemId, upload, onlyIfNone } = input;
	const { photoId } = await requireVisibleStockItem(deps, actor, stockItemId);
	const mime = mimeOf(upload);
	if (onlyIfNone && photoId !== null) return photoId;

	const id = deps.ids.next();
	const filePath = await deps.media.put(`${id}.${IMAGE_EXT[mime]}`, upload.image);
	const stored = await deps.pictures.put(
		{
			id,
			householdId: actor.householdId,
			stockItemId,
			createdBy: actor.userId,
			filePath,
			mime,
			width: upload.width,
			height: upload.height,
			sizeBytes: upload.image.byteLength,
			createdAt: deps.clock.now()
		},
		onlyIfNone
	);
	const unused = stored ? stored.unused : filePath;
	if (unused !== null) await deleteLeftFiles(deps, [unused]);
	if (!stored) throw new StockItemGoneError();
	return stored.photoId;
}

/** Take the picture off an item the member can see; nothing happens without one. */
export async function removeStockPicture(
	deps: Pick<StockPictureDeps, 'stock' | 'pictures' | 'media' | 'log'>,
	actor: GiftActor,
	{ stockItemId }: { stockItemId: string }
): Promise<void> {
	await requireVisibleStockItem(deps, actor, stockItemId);
	const file = await deps.pictures.remove(actor.householdId, stockItemId);
	if (file !== null) await deleteLeftFiles(deps, [file]);
}
