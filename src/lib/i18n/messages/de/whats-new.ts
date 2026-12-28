import type { WhatsNewMessages } from '../en/whats-new';

/** German for `messages/en/whats-new.ts`. */
export const whatsNew: WhatsNewMessages = {
	'whatsNew.title': 'Was ist neu?',
	'whatsNew.pageTitle': 'Was ist neu? · Stella',
	'whatsNew.blurb': 'Was sich mit den letzten Versionen für dich geändert hat',
	'whatsNew.intro': 'Was sich mit den letzten Versionen für dich geändert hat, die neueste zuerst.',
	'whatsNew.version': (p) => `Stella ${p.version}`,
	'whatsNew.thisVersion': 'Diese Version',
	'whatsNew.one': (p) => `Neu in Stella ${p.version}`,
	'whatsNew.many': 'Neu, seit du zuletzt hier warst',
	'whatsNew.range': (p) => `${p.count} Versionen, ${p.from} bis ${p.to}`,
	'whatsNew.announce': (p) =>
		`Stella wurde auf ${p.version} aktualisiert. Was neu ist, steht auf dieser Seite.`,
	'whatsNew.all': 'Alle Neuerungen',
	'whatsNew.gotIt': 'Verstanden',
	'whatsNew.empty.title': 'Noch keine Neuerungen',
	'whatsNew.empty.hint': 'Nach einem Update findest du hier, was darin neu ist.'
};
