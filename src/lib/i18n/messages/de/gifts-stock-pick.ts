import type { GiftsStockPickMessages } from '../en/gifts-stock-pick';

// *From the stock…* on a person and the coming-up list of *Assign…* (docs/dev/02 §2.25.17).

export const giftsStockPick: GiftsStockPickMessages = {
	'gifts.stock.pick.menu': 'Aus dem Vorrat…',
	'gifts.stock.pick.line': (p) =>
		p.count === 1 ? '1 Geschenk im Vorrat' : `${p.count} Geschenke im Vorrat`,
	'gifts.stock.pick.forBirthday': 'Eines zum Geburtstag aussuchen',
	'gifts.stock.pick.forChristmas': 'Eines zu Weihnachten aussuchen',
	'gifts.stock.pick.title': 'Aus dem Vorrat',
	'gifts.stock.pick.titleBirthday': 'Aus dem Vorrat zum Geburtstag',
	'gifts.stock.pick.titleChristmas': 'Aus dem Vorrat zu Weihnachten',
	'gifts.stock.pick.fitting': 'Frei, und das Alter passt',
	'gifts.stock.pick.others': 'Außerdem frei',
	'gifts.stock.pick.anyAge': 'jedes Alter',
	'gifts.stock.pick.outside': 'außerhalb der Altersangabe',
	'gifts.stock.pick.given': (p) => `${p.year} schon geschenkt`,
	'gifts.stock.pick.noneFree': 'Im Vorrat ist nichts frei.',
	'gifts.stock.pick.nothingElse': 'Sonst ist im Vorrat nichts für diese Person.',
	'gifts.stock.pick.toStock': 'Zum Geschenkvorrat',
	'gifts.stock.assign.comingUp': 'In den nächsten 90 Tagen',
	'gifts.stock.assign.christmasOn': (p) => `Weihnachten · ${p.day}`,
	'gifts.stock.assign.turns': (p) => `wird ${p.age}`
};
