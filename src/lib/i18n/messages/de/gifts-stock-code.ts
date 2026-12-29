import type { GiftsStockCodeMessages } from '../en/gifts-stock-code';

/** German for `messages/en/gifts-stock-code.ts`. */
export const giftsStockCode: GiftsStockCodeMessages = {
	'gifts.stock.raised': (p) =>
		`${p.count === 1 ? 'Noch eins' : `${p.count} weitere`} von „${p.title}“${p.place ? ` · ${p.place}` : ''}`
};
