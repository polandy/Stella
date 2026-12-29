import type { GiftsStockCodeMessages } from '../en/gifts-stock-code';

/** German for `messages/en/gifts-stock-code.ts`. */
export const giftsStockCode: GiftsStockCodeMessages = {
	'gifts.stock.raised': (p) =>
		`${p.count === 1 ? 'Noch eins' : `${p.count} weitere`} von „${p.title}“${p.place ? ` · ${p.place}` : ''}`,
	'gifts.stock.picture.label': 'Bild',
	'gifts.stock.picture.hint': 'Klein, nur zum Wiedererkennen.',
	'gifts.stock.picture.photo': 'Foto',
	'gifts.stock.picture.choose': 'Bild wählen',
	'gifts.stock.picture.own': 'Eigenes Bild',
	'gifts.stock.picture.remove': 'Bild entfernen',
	'gifts.stock.picture.alt': (p) => `Bild von ${p.title}`
};
