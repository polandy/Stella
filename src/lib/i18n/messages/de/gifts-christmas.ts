import type { GiftsChristmasMessages } from '../en/gifts-christmas';

/** German for `messages/en/gifts-christmas.ts`. */
export const giftsChristmas: GiftsChristmasMessages = {
	'gifts.christmas.title': 'Weihnachten',
	'gifts.christmas.counts': (p) =>
		`${p.ready} bereit · ${p.toBuy} zu besorgen · ${p.nothing} noch ohne Geschenk`,
	'gifts.christmas.barLabel': (p) =>
		`${p.ready} bereit, ${p.toBuy} zu besorgen, ${p.nothing} ohne Geschenk`,
	'gifts.christmas.state.nothing': 'Nichts',
	'gifts.christmas.state.toBuy': 'Zu besorgen',
	'gifts.christmas.state.ready': 'Bereit',
	'gifts.christmas.nothingYet': 'Noch nichts',
	'gifts.christmas.nothingLastYear': (p) => `Noch nichts · letztes Jahr: ${p.title}`,
	'gifts.christmas.ideasOnly': (p) =>
		p.count === 1 ? '1 Idee, nichts besorgt' : `${p.count} Ideen, nichts besorgt`,
	'gifts.christmas.readyLine': (p) => `Bereit: ${p.titles}`,
	'gifts.christmas.empty':
		'Auf der Weihnachtsliste steht noch niemand. Sie füllt sich, sobald du eine Idee für Weihnachten notierst.'
};
