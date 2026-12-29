// The gift stock and product codes (docs/dev/02 §2.25.17).

export const giftsStockCode = {
	'gifts.stock.raised': (p: { count: number; title: string; place: string | null }) =>
		`${p.count === 1 ? 'One' : p.count} more of “${p.title}”${p.place ? ` · ${p.place}` : ''}`,
	'gifts.stock.picture.label': 'Picture',
	'gifts.stock.picture.hint': 'Small, only to recognise it.',
	'gifts.stock.picture.photo': 'Photo',
	'gifts.stock.picture.choose': 'Choose a picture',
	'gifts.stock.picture.own': 'Your own picture',
	'gifts.stock.picture.remove': 'Remove the picture',
	'gifts.stock.picture.alt': (p: { title: string }) => `Picture of ${p.title}`
};

export type GiftsStockCodeMessages = typeof giftsStockCode;
