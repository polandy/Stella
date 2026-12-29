import type { GiftsStockSuggestMessages } from '../en/gifts-stock-suggest';

/** German for `messages/en/gifts-stock-suggest.ts`. */
export const giftsStockSuggest: GiftsStockSuggestMessages = {
	'gifts.stock.suggest.open': 'Für wen passt das?',
	'gifts.stock.suggest.nobodyNear':
		'In den nächsten 90 Tagen hat niemand einen Anlass, zu dem es passt.',
	'gifts.stock.suggest.ask': 'Den Assistenten fragen',
	'gifts.stock.suggest.title': 'Der Assistent schlägt vor',
	'gifts.stock.suggest.reading': 'Der Assistent liest…',
	'gifts.stock.suggest.still': (p) =>
		`Liest noch · ${p.seconds} s. Ein lokales Modell kann bis zu einer Minute brauchen.`,
	'gifts.stock.suggest.none': 'Der Assistent hat nichts Passendes gefunden.',
	'gifts.stock.suggest.found': (p) => (p.count === 1 ? '1 Vorschlag' : `${p.count} Vorschläge`),
	'gifts.stock.suggest.leftOut': (p) =>
		p.count === 1
			? '1 weiterer passte nicht und fehlt hier.'
			: `${p.count} weitere passten nicht und fehlen hier.`,
	'gifts.stock.suggest.readsPerson':
		'Liest Ideen, Notizen, Schule und frühere Geschenke dieser Person. Gespeichert wird erst beim Vergeben.',
	'gifts.stock.suggest.onlySuggestions': 'Nur Vorschläge. Gespeichert wird erst beim Vergeben.'
};
