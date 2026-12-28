// The shapes are computed in `#lib/dates/labels.js`; only the wording lives here.

export const dates = {
	'dates.inDays': (p: { days: number }) => `in ${p.days} days`,
	'dates.hasBirthday': 'has a birthday',
	// A birthday value kept beside the profile's when the rows were moved (docs/dev/02 §2.13.2).
	'dates.otherBirthday': 'Other birthday',
	'dates.otherBirthdayYear': (p: { year: string }) => `Other birthday: ${p.year}`,
	'dates.turns': (p: { age: number }) => `turns ${p.age}`,
	'dates.namedAnniversary': (p: { label: string; years: number }) =>
		`${p.label} · ${p.years} years`,
	'dates.hasAnniversary': 'has an anniversary',
	'dates.yearsTogether': (p: { years: number }) => `${p.years} years together`,
	'dates.somethingComingUp': 'has something coming up',
	'dates.ago.aYear': 'a year ago',
	'dates.ago.years': (p: { years: number }) => `${p.years} years ago`,
	'dates.ago.months': (p: { months: number }) => `${p.months} months ago`,
	'dates.ago.weeks': (p: { weeks: number }) => `${p.weeks} weeks ago`,
	'dates.ago.days': (p: { days: number }) => `${p.days} days ago`,
	// An event in a member's subscribed calendar (§2.13.4).
	'dates.feed.birthday': (p: { name: string }) => `${p.name}'s birthday`,
	'dates.feed.anniversary': (p: { name: string }) => `${p.name}'s anniversary`,
	'dates.feed.custom': (p: { name: string; label: string }) => `${p.name}: ${p.label}`,
	'dates.feed.todo': (p: { title: string; name: string }) => `To-do: ${p.title} (${p.name})`,
	'dates.feed.giftIdea': (p: { title: string; name: string }) =>
		`Gift idea: ${p.title} (${p.name})`,
	// An outing idea's one entry, when its time starts to draw near (docs/dev/02 §2.27.11).
	'dates.feed.plan': (p: { title: string; name: string }) => `Outing ahead: ${p.title} (${p.name})`,
	'dates.feed.born': (p: { year: number }) => `Born ${p.year}`,
	'dates.feed.since': (p: { year: number }) => `Since ${p.year}`,
	// Turning a muted date back on from the person's page (docs/dev/02 §2.13.2).
	'dates.unmute': 'Show again',
	'dates.unmuteFor': (p: { what: string }) => `Show ${p.what} on Home again`,
	'dates.birthday.none': 'not entered',
	'dates.birthday.enter': 'Enter',
	'dates.birthday.change': 'Change birthday',
	'dates.birthday.removed': 'Birthday removed',
	'dates.birthday.showOnHome': 'Show birthday on Home',
	'dates.birthday.yearIfKnown': 'Year, if known',
	'dates.birthday.orAge': 'or age',
	'dates.birthday.guessed': 'The age is only estimated',
	'dates.birthday.yearBlank': 'An empty year means: year unknown.',
	'dates.birthday.aboutAround': (p: { age: string; year: string }) => `${p.age} (around ${p.year})`,
	'dates.hidden': 'Not on Home any more',
	'dates.unmuted': 'Shown on Home again',
	// A death on the person's page (docs/dev/02 §2.13.6).
	'dates.died': 'Died',
	'dates.died.record': 'Died …',
	'dates.died.menu': 'Died …',
	'dates.died.day': 'Day of death, if you know it',
	'dates.died.dayNotKnown': 'Day not known',
	'dates.died.addDay': 'Add the day',
	'dates.died.changeDay': 'Change the day',
	'dates.died.not': 'Not deceased',
	'dates.died.hint': 'No birthday reminder and no age from now on.',
	'dates.died.widowsMarriage': (p: { name: string }) =>
		`The marriage to ${p.name} ends with the death and reads as widowed.`,
	'dates.died.widowsPartnership': (p: { name: string }) =>
		`The partnership with ${p.name} ends with the death and reads as widowed.`
};

/** The key set every translation of this area has to provide. */
export type DatesMessages = typeof dates;
