import type { GiftsStockFormMessages } from '../en/gifts-stock-form';

/** German for `messages/en/gifts-stock-form.ts`. */
export const giftsStockForm: GiftsStockFormMessages = {
	'gifts.stock.form.edit': (p) => `„${p.title}“ ändern`,
	'gifts.stock.form.count': 'Wie viele?',
	'gifts.stock.form.fewer': 'Eins weniger',
	'gifts.stock.form.more': 'Eins mehr',
	'gifts.stock.form.where': 'Wo liegt es?',
	'gifts.stock.form.elsewhere': 'Woanders…',
	'gifts.stock.form.more.open': 'Mehr',
	'gifts.stock.form.boughtOn': 'Gekauft am',
	'gifts.stock.form.boughtAt': 'Gekauft bei',
	'gifts.stock.form.boughtAtPlaceholder': 'Laden oder Website',
	'gifts.stock.form.ageFrom': 'Ab Alter',
	'gifts.stock.form.ageTo': 'Bis Alter',
	'gifts.stock.form.valueHint': 'Pro Stück',
	'gifts.stock.form.description': 'Beschreibung',
	'gifts.stock.form.descriptionPlaceholder': 'Kommt mit dem Nachschlagen, oder schreib selbst.',
	'gifts.stock.form.descriptionHint': 'Hilft beim Suchen.',
	'gifts.stock.form.descriptionCount': (p) => `${p.n} von ${p.max} Zeichen`,
	'gifts.stock.form.descriptionEmpty': 'Leeren',
	'gifts.stock.form.addedOn': (p) => `Erfasst am ${p.day}`,
	'gifts.stock.form.save': (p) => `${p.count} in den Vorrat`,
	'gifts.stock.form.shared': 'Mit dem Haushalt geteilt',
	'gifts.stock.form.private': 'Nur du siehst es'
};
