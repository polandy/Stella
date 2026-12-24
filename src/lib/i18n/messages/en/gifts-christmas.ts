// The Christmas card of *By occasion* (docs/dev/02 §2.25.18).

export const giftsChristmas = {
	'gifts.christmas.title': 'Christmas',
	'gifts.christmas.counts': (p: { ready: number; toBuy: number; nothing: number }) =>
		`${p.ready} ready · ${p.toBuy} to buy · ${p.nothing} with nothing yet`,
	'gifts.christmas.barLabel': (p: { ready: number; toBuy: number; nothing: number }) =>
		`${p.ready} ready, ${p.toBuy} to buy, ${p.nothing} with nothing`,
	'gifts.christmas.state.nothing': 'Nothing',
	'gifts.christmas.state.toBuy': 'To buy',
	'gifts.christmas.state.ready': 'Ready',
	'gifts.christmas.nothingYet': 'Nothing yet',
	'gifts.christmas.nothingLastYear': (p: { title: string }) =>
		`Nothing yet · last year: ${p.title}`,
	'gifts.christmas.ideasOnly': (p: { count: number }) =>
		p.count === 1 ? '1 idea, nothing bought' : `${p.count} ideas, nothing bought`,
	'gifts.christmas.readyLine': (p: { titles: string }) => `Ready: ${p.titles}`,
	'gifts.christmas.empty':
		'Nobody is on the Christmas list yet. It fills when you note an idea for Christmas.',
	'gifts.christmas.ideaFor': (p: { name: string }) => `Idea for ${p.name}…`,
	'gifts.christmas.ideaTooLong': (p: { max: number }) =>
		`An idea can be at most ${p.max} characters.`,
	'gifts.christmas.add': 'Add',
	'gifts.christmas.ideaMissing': 'Write the idea first.',
	'gifts.christmas.ideaNoted': (p: { name: string }) => `Idea noted for ${p.name}`,
	'gifts.christmas.openPage': (p: { name: string }) => `Open ${p.name}’s page`,
	'gifts.christmas.someoneElse': 'Someone else for Christmas',
	'gifts.christmas.pick': 'Type a name…',
	'gifts.christmas.takeOff': 'Take off the list',
	'gifts.christmas.takeOffLabel': (p: { name: string }) => `Take ${p.name} off the Christmas list`,
	'gifts.christmas.isOn': (p: { name: string }) => `${p.name} is on the Christmas list`,
	'gifts.christmas.isOff': (p: { name: string }) => `${p.name} is off the Christmas list`,
	'gifts.christmas.toggle': (p: { name: string }) => `Gifts for ${p.name}`
};

/** The key set every translation of this area has to provide. */
export type GiftsChristmasMessages = typeof giftsChristmas;
