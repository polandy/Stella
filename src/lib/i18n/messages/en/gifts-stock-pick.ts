// *From the stock…* on a person and the coming-up list of *Assign…* (docs/dev/02 §2.25.17).

export const giftsStockPick = {
	'gifts.stock.pick.menu': 'From the stock…',
	'gifts.stock.pick.line': (p: { count: number }) =>
		p.count === 1 ? '1 present in the stock' : `${p.count} presents in the stock`,
	'gifts.stock.pick.forBirthday': 'Pick one for the birthday',
	'gifts.stock.pick.forChristmas': 'Pick one for Christmas',
	'gifts.stock.pick.title': 'From the stock',
	'gifts.stock.pick.titleBirthday': 'From the stock for the birthday',
	'gifts.stock.pick.titleChristmas': 'From the stock for Christmas',
	'gifts.stock.pick.fitting': 'Free, and the age fits',
	'gifts.stock.pick.others': 'Also free',
	'gifts.stock.pick.anyAge': 'any age',
	'gifts.stock.pick.outside': 'outside the ages',
	'gifts.stock.pick.given': (p: { year: string }) => `already given in ${p.year}`,
	'gifts.stock.pick.noneFree': 'Nothing free in the stock.',
	'gifts.stock.pick.nothingElse': 'Nothing else in the stock for them.',
	'gifts.stock.pick.toStock': 'Open the gift stock',
	'gifts.stock.assign.comingUp': 'Coming up in the next 90 days',
	'gifts.stock.assign.christmasOn': (p: { day: string }) => `Christmas · ${p.day}`,
	'gifts.stock.assign.turns': (p: { age: number }) => `turns ${p.age}`
};

export type GiftsStockPickMessages = typeof giftsStockPick;
