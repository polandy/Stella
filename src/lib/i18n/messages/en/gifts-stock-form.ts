// The gift stock's add and change form (docs/dev/02 §2.25.17).

export const giftsStockForm = {
	'gifts.stock.form.edit': (p: { title: string }) => `Change “${p.title}”`,
	'gifts.stock.form.count': 'How many?',
	'gifts.stock.form.fewer': 'One fewer',
	'gifts.stock.form.more': 'One more',
	'gifts.stock.form.where': 'Where is it kept?',
	'gifts.stock.form.elsewhere': 'Somewhere else…',
	'gifts.stock.form.more.open': 'More',
	'gifts.stock.form.boughtOn': 'Bought on',
	'gifts.stock.form.boughtAt': 'Bought at',
	'gifts.stock.form.boughtAtPlaceholder': 'Shop or website',
	'gifts.stock.form.ageFrom': 'From age',
	'gifts.stock.form.ageTo': 'To age',
	'gifts.stock.form.valueHint': 'Per piece',
	'gifts.stock.form.description': 'Description',
	'gifts.stock.form.descriptionPlaceholder': 'Comes with the lookup, or write your own.',
	'gifts.stock.form.descriptionHint': 'Helps when searching.',
	'gifts.stock.form.descriptionCount': (p: { n: number; max: number }) =>
		`${p.n} of ${p.max} characters`,
	'gifts.stock.form.descriptionEmpty': 'Empty it',
	'gifts.stock.form.addedOn': (p: { day: string }) => `Added on ${p.day}`,
	'gifts.stock.form.save': (p: { count: number }) => `Add ${p.count} to stock`,
	'gifts.stock.form.shared': 'Shared with the household',
	'gifts.stock.form.private': 'Only you see it'
};

export type GiftsStockFormMessages = typeof giftsStockForm;
