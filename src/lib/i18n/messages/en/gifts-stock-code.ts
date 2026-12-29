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
	'gifts.stock.picture.alt': (p: { title: string }) => `Picture of ${p.title}`,
	'gifts.stock.code.label': 'Code (EAN), if you want to type it',
	'gifts.stock.code.hint': 'The number under the barcode. Stella then looks up the name.',
	'gifts.stock.code.looking': 'Looking it up …',
	'gifts.stock.code.found': (p: { source: string }) => `Found: ${p.source}`,
	'gifts.stock.code.source.dnb': 'German National Library',
	'gifts.stock.code.source.upcitemdb': 'UPCitemdb',
	'gifts.stock.code.source.demo': 'Demo',
	'gifts.stock.code.withDescription': 'with a description',
	'gifts.stock.code.inStock': (p: { count: number; free: number }) =>
		`Already in the stock: ${p.count} bought · ${p.free} free`,
	'gifts.stock.code.unknown':
		'Nothing is known about this code. Give it a name, or save it and name it later.',
	'gifts.stock.code.later': 'No connection: save it now and look the name up later.',
	'gifts.stock.code.byHand': 'Type the name; looking up is switched off on this Stella.',
	'gifts.stock.code.edit': 'This item’s code. Changing it looks nothing up.',
	'gifts.stock.code.countOne': 'Count one more',
	'gifts.stock.code.suggested': 'Suggested by the lookup',
	'gifts.stock.code.leftOut': 'Suggestion left out',
	'gifts.stock.code.dropPicture': 'Leave the picture out',
	'gifts.stock.code.useSuggestion': 'Use the suggestion',
	'gifts.stock.code.fromLookup': 'from the lookup',
	'gifts.stock.code.emptied': 'suggestion emptied',
	'gifts.stock.name.missing': 'Name missing',
	'gifts.stock.name.count': (p: { count: number }) => `${p.count} without a name`,
	'gifts.stock.name.why': 'Scanned without a connection, or not found.',
	'gifts.stock.name.lookUp': 'Look up names',
	'gifts.stock.name.answer': (p: { named: number; left: number }) =>
		`${p.named} named, ${p.left} still without a name`,
	'gifts.stock.name.all': 'All named'
};

export type GiftsStockCodeMessages = typeof giftsStockCode;
