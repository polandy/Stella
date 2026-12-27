// What an update brought: Home's notice and the full list (docs/dev/09 §9.4); the text itself is `whatsnew.md`.

export const whatsNew = {
	'whatsNew.title': 'What’s new?',
	'whatsNew.pageTitle': 'What’s new? · Stella',
	'whatsNew.blurb': 'What the latest versions changed for you',
	'whatsNew.intro': 'What the latest versions changed for you, newest first.',
	'whatsNew.version': (p: { version: string }) => `Stella ${p.version}`,
	'whatsNew.thisVersion': 'This version',
	'whatsNew.one': (p: { version: string }) => `New in Stella ${p.version}`,
	'whatsNew.many': 'New since you were last here',
	'whatsNew.range': (p: { count: number; from: string; to: string }) =>
		`${p.count} versions, ${p.from} to ${p.to}`,
	'whatsNew.announce': (p: { version: string }) =>
		`Stella was updated to ${p.version}. What is new is on this page.`,
	'whatsNew.all': 'All news',
	'whatsNew.gotIt': 'Got it',
	'whatsNew.empty.title': 'No news yet',
	'whatsNew.empty.hint': 'After an update you will find here what is new in it.'
};

type Shape = typeof whatsNew;
/** The keys and parameters a translation must provide. */
export type WhatsNewMessages = {
	[K in keyof Shape]: Shape[K] extends string ? string : Shape[K];
};
