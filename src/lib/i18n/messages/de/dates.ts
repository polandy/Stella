import type { DatesMessages } from '../en/dates';

/** German for `messages/en/dates.ts`. */
export const dates: DatesMessages = {
	'dates.inDays': (p) => `in ${p.days} Tagen`,
	'dates.hasBirthday': 'hat Geburtstag',
	'dates.otherBirthday': 'Anderer Geburtstag',
	'dates.otherBirthdayYear': (p) => `Anderer Geburtstag: ${p.year}`,
	'dates.turns': (p) => `wird ${p.age}`,
	'dates.namedAnniversary': (p) => `${p.label} · ${p.years} Jahre`,
	'dates.hasAnniversary': 'hat einen Jahrestag',
	'dates.yearsTogether': (p) => `${p.years} Jahre zusammen`,
	'dates.somethingComingUp': 'hat etwas vor sich',
	'dates.ago.aYear': 'vor einem Jahr',
	'dates.ago.years': (p) => `vor ${p.years} Jahren`,
	'dates.ago.months': (p) => `vor ${p.months} Monaten`,
	'dates.ago.weeks': (p) => `vor ${p.weeks} Wochen`,
	'dates.ago.days': (p) => `vor ${p.days} Tagen`,
	'dates.feed.birthday': (p) => `Geburtstag von ${p.name}`,
	'dates.feed.anniversary': (p) => `Jahrestag von ${p.name}`,
	'dates.feed.custom': (p) => `${p.name}: ${p.label}`,
	'dates.feed.todo': (p) => `Zu tun: ${p.title} (${p.name})`,
	'dates.feed.giftIdea': (p) => `Geschenkidee: ${p.title} (${p.name})`,
	'dates.feed.plan': (p) => `Unternehmung steht an: ${p.title} (${p.name})`,
	'dates.feed.born': (p) => `Geboren ${p.year}`,
	'dates.feed.since': (p) => `Seit ${p.year}`,
	'dates.unmute': 'Wieder zeigen',
	'dates.unmuteFor': (p) => `${p.what} wieder auf der Startseite zeigen`,
	'dates.unmuted': 'Wieder auf der Startseite',
	// A death on the person's page (docs/dev/02 §2.13.6).
	'dates.died': 'Gestorben',
	'dates.died.record': 'Gestorben …',
	'dates.died.menu': 'Gestorben …',
	'dates.died.day': 'Todestag, falls bekannt',
	'dates.died.dayNotKnown': 'Tag nicht bekannt',
	'dates.died.addDay': 'Tag ergänzen',
	'dates.died.changeDay': 'Tag ändern',
	'dates.died.not': 'Nicht gestorben',
	'dates.died.hint': 'Ab jetzt keine Geburtstagserinnerung und kein Alter mehr.',
	'dates.died.widowsMarriage': (p: { name: string }) =>
		`Die Ehe mit ${p.name} endet mit dem Tod und gilt als verwitwet.`,
	'dates.died.widowsPartnership': (p: { name: string }) =>
		`Die Partnerschaft mit ${p.name} endet mit dem Tod und gilt als verwitwet.`
};
