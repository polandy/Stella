import type { GiftDeps } from '../gifts/gifts';
import {
	addStockItem,
	editStockItem,
	removeStockItem,
	requireVisibleStockItem
} from '../gifts/stock';
import { assignFromStock } from '../gifts/stock-assign';
import { removeStockPicture, type StockPictureDeps } from '../gifts/stock-picture';
import type { CommandHandlers, CommandReceiptRepository } from './dispatch';
import { attachStockPhoto } from './photos';

// The commands for the presents bought ahead (docs/dev/02 §2.25.17).

/** What the stock commands are applied with. */
export interface StockContexts {
	receipts: Pick<CommandReceiptRepository, 'find'>;
	gifts: { stockDeps: StockPictureDeps; giftDeps: GiftDeps };
}

type StockType =
	| 'stock.add'
	| 'stock.edit'
	| 'stock.remove'
	| 'stock.assign'
	| 'stock.pictureFor'
	| 'stock.photo'
	| 'stock.photoRemove';

/** The handlers of the `stock.*` commands. */
export function stockHandlers({
	receipts,
	gifts
}: StockContexts): Pick<CommandHandlers, StockType> {
	return {
		// Added on a phone or online; a rewrite or a removal waits for Stella.
		'stock.add': (actor, payload, issuedAt) =>
			addStockItem(gifts.stockDeps, actor, payload, issuedAt),
		'stock.edit': (actor, payload) => editStockItem(gifts.stockDeps, actor, payload),
		'stock.remove': (actor, payload) => removeStockItem(gifts.stockDeps, actor, payload),
		'stock.assign': (actor, payload) =>
			assignFromStock({ ...gifts.stockDeps, ...gifts.giftDeps }, actor, payload),
		// Checks the item once; the photo following it lands there (`photos.ts`).
		'stock.pictureFor': async (actor, { stockItemId }) => {
			await requireVisibleStockItem(gifts.stockDeps, actor, stockItemId);
			return { stockItemId, raisedBy: null };
		},
		'stock.photo': (actor, payload) =>
			attachStockPhoto({ receipts, pictures: gifts.stockDeps }, actor, payload),
		'stock.photoRemove': async (actor, payload) => {
			await removeStockPicture(gifts.stockDeps, actor, payload);
			return { stockItemId: payload.stockItemId };
		}
	};
}
