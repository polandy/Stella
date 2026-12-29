// The gift stock and product codes (docs/dev/02 §2.25.17).

export const giftsStockCode = {
	'gifts.stock.raised': (p: { count: number; title: string; place: string | null }) =>
		`${p.count === 1 ? 'One' : p.count} more of “${p.title}”${p.place ? ` · ${p.place}` : ''}`
};

export type GiftsStockCodeMessages = typeof giftsStockCode;
