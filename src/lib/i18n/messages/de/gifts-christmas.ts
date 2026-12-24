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
		'Auf der Weihnachtsliste steht noch niemand. Sie füllt sich, sobald du eine Idee für Weihnachten notierst.',
	'gifts.christmas.ideaFor': (p) => `Idee für ${p.name}…`,
	'gifts.christmas.ideaTooLong': (p) => `Eine Idee darf höchstens ${p.max} Zeichen lang sein.`,
	'gifts.christmas.add': 'Hinzufügen',
	'gifts.christmas.ideaMissing': 'Schreib zuerst die Idee.',
	'gifts.christmas.ideaNoted': (p) => `Idee für ${p.name} notiert`,
	'gifts.christmas.openPage': (p) => `Seite von ${p.name} öffnen`,
	'gifts.christmas.someoneElse': 'Noch jemand für Weihnachten',
	'gifts.christmas.pick': 'Namen tippen…',
	'gifts.christmas.takeOff': 'Von der Liste nehmen',
	'gifts.christmas.takeOffLabel': (p) => `${p.name} von der Weihnachtsliste nehmen`,
	'gifts.christmas.isOn': (p) => `${p.name} steht auf der Weihnachtsliste`,
	'gifts.christmas.isOff': (p) => `${p.name} steht nicht mehr auf der Weihnachtsliste`,
	'gifts.christmas.toggle': (p) => `Geschenke für ${p.name}`
};
