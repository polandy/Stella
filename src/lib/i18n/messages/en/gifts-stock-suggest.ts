// *Who could this suit?* on a stock item and *Ask the assistant* on a person (docs/dev/02 §2.28.18).

export const giftsStockSuggest = {
	'gifts.stock.suggest.open': 'Who could this suit?',
	'gifts.stock.suggest.nobodyNear': 'Nobody it fits has an occasion in the next 90 days.',
	'gifts.stock.suggest.ask': 'Ask the assistant',
	'gifts.stock.suggest.title': 'The assistant suggests',
	'gifts.stock.suggest.reading': 'The assistant is reading…',
	'gifts.stock.suggest.still': (p: { seconds: number }) =>
		`Still reading · ${p.seconds} s. A local model can take up to a minute.`,
	'gifts.stock.suggest.none': 'The assistant found nothing that suits.',
	'gifts.stock.suggest.found': (p: { count: number }) =>
		p.count === 1 ? '1 suggestion' : `${p.count} suggestions`,
	'gifts.stock.suggest.leftOut': (p: { count: number }) =>
		p.count === 1
			? '1 more did not fit and is left out.'
			: `${p.count} more did not fit and are left out.`,
	'gifts.stock.suggest.readsPerson':
		'Reads their ideas, notes, school and what they got before. Nothing is saved until you assign.',
	'gifts.stock.suggest.onlySuggestions': 'Suggestions only. Nothing is saved until you assign.'
};

export type GiftsStockSuggestMessages = typeof giftsStockSuggest;
