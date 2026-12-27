import type { NameablePerson } from '../../src/lib/assistant/people';
import type { RecordKind, RecordStage } from '../../src/lib/assistant/records';

// An invented household of realistic size: every name, birthday, link and record here is made up.

export type Relation =
	| 'parent'
	| 'child'
	| 'sibling'
	| 'half_sibling'
	| 'partner'
	| 'spouse'
	| 'grandparent'
	| 'grandchild'
	| 'aunt_uncle'
	| 'niece_nephew'
	| 'cousin'
	| 'godparent'
	| 'godchild'
	| 'parent_in_law'
	| 'child_in_law'
	| 'sibling_in_law'
	| 'friend'
	| 'neighbour'
	| 'colleague'
	| 'knows';

export interface EvalPerson extends NameablePerson {
	/** `YYYY-MM-DD` or `--MM-DD`. */
	birthday: string | null;
}

/** `a` is `relation` of `b`. */
export interface EvalLink {
	a: string;
	b: string;
	relation: Relation;
}

/** Something noted about a person before the cases' texts are written. */
export interface EvalRecord {
	/** The person's id. */
	of: string;
	kind: RecordKind;
	/** What it says; null for a wedding anniversary nobody labelled. */
	title: string | null;
	/** `open` unless said. */
	stage?: RecordStage;
	/** Of a moment: the day it tells of. */
	on?: string;
}

const person = (
	id: string,
	first: string,
	last: string,
	more: { nick?: string; former?: string; birthday?: string } = {}
): EvalPerson => ({
	id,
	displayName: `${first} ${last}`,
	firstName: first,
	lastName: last,
	nickname: more.nick ?? null,
	formerName: more.former ?? null,
	birthday: more.birthday ?? null
});

/** The people the cases speak of. */
const NAMED: EvalPerson[] = [
	person('clara', 'Clara', 'Muster', { birthday: '1984-05-09' }),
	person('hans', 'Hans', 'Muster', { birthday: '1982-11-30' }),
	person('leo', 'Leo', 'Muster', { birthday: '2016-06-14' }),
	person('vreni', 'Vreni', 'Muster', { birthday: '1951-02-20' }),
	person('lea', 'Lea', 'Brunner', { birthday: '1995-01-08' }),
	person('ben', 'Ben', 'Brunner', { birthday: '1992-08-17' }),
	person('markus', 'Markus', 'Brunner', { birthday: '1962-03-03' }),
	person('sandra', 'Sandra', 'Brunner', { former: 'Keller', birthday: '1964-10-12' }),
	person('noah-k', 'Noah', 'Keller', { birthday: '1990-04-22' }),
	person('noah-w', 'Noah', 'Weber', { birthday: '2021-10-17' }),
	person('mia', 'Mia', 'Weber', { birthday: '1991-12-28' }),
	person('anna-k', 'Anna', 'Keller', { birthday: '1966-07-01' }),
	person('anna-w', 'Anna', 'Weber', { birthday: '1989-09-05' }),
	person('anna-f', 'Anna', 'Frei', { nick: 'Änni', birthday: '1978-01-15' }),
	person('tim', 'Tim', 'Frei', { birthday: '2015-03-27' }),
	person('jonas', 'Jonas', 'Graf', { birthday: '1987-12-20' }),
	person('nina', 'Nina', 'Graf', { birthday: '1988-02-11' }),
	person('luca', 'Luca', 'Graf', { birthday: '2018-09-09' }),
	person('emma', 'Emma', 'Steiner', { birthday: '1979-06-06' }),
	person('oskar', 'Oskar', 'Steiner', { birthday: '2012-05-25' }),
	person('rosa', 'Rosa', 'Steiner', { birthday: '1947-08-02' }),
	person('felix-h', 'Felix', 'Huber', { birthday: '1981-04-04' }),
	person('felix-b', 'Felix', 'Baumann', { birthday: '1999-11-11' }),
	person('nora', 'Nora', 'Huber', { birthday: '1983-07-19' }),
	person('sophie', 'Sophie', 'Lüthi', { birthday: '1990-01-31' }),
	person('theo', 'Theo', 'Lüthi', { birthday: '2019-12-05' }),
	person('elias', 'Elias', 'Zimmermann', { birthday: '1975-10-10' }),
	person('greta', 'Greta', 'Zimmermann', { birthday: '1977-03-15' })
];

const FILLER_FIRST = (
	'Lena Leon Laura Lukas Peter Maria Ella Nino Simon Julia David Sarah Martin Eva Stefan Karin Daniel Ursula ' +
	'Thomas Monika Fabian Selina Marco Petra Reto Silvia Beat Doris Patrick Alina Samuel Livia Joel Jana Dario Elena'
).split(' ');
const FILLER_LAST =
	'Ammann Bieri Christen Egli Fischer Gerber Hofer Imhof Jost Kunz Lang Moser Naef Ott'.split(' ');

/** Everybody else: shared first and last names, so a first name alone is often not enough. */
const FILLERS: EvalPerson[] = Array.from({ length: 122 }, (_, index) => {
	const first = FILLER_FIRST[(index * 7) % FILLER_FIRST.length] ?? 'Lena';
	const last = FILLER_LAST[(index * 5 + Math.floor(index / 14)) % FILLER_LAST.length] ?? 'Ott';
	const month = String((index % 12) + 1).padStart(2, '0');
	const day = String(((index * 11) % 28) + 1).padStart(2, '0');
	return person(`x${index}`, first, last, {
		birthday: `${1945 + ((index * 13) % 75)}-${month}-${day}`
	});
});

export const PEOPLE: readonly EvalPerson[] = [...NAMED, ...FILLERS];

export const LINKS: readonly EvalLink[] = [
	{ a: 'clara', b: 'hans', relation: 'spouse' },
	{ a: 'clara', b: 'leo', relation: 'parent' },
	{ a: 'hans', b: 'leo', relation: 'parent' },
	{ a: 'vreni', b: 'hans', relation: 'parent' },
	{ a: 'ben', b: 'lea', relation: 'sibling' },
	{ a: 'markus', b: 'sandra', relation: 'spouse' },
	{ a: 'markus', b: 'ben', relation: 'parent' },
	{ a: 'sandra', b: 'ben', relation: 'parent' },
	{ a: 'markus', b: 'lea', relation: 'parent' },
	{ a: 'noah-k', b: 'mia', relation: 'partner' },
	{ a: 'nina', b: 'jonas', relation: 'spouse' },
	{ a: 'nina', b: 'luca', relation: 'parent' },
	{ a: 'emma', b: 'oskar', relation: 'parent' },
	{ a: 'rosa', b: 'emma', relation: 'parent' },
	{ a: 'tim', b: 'luca', relation: 'friend' },
	{ a: 'elias', b: 'greta', relation: 'spouse' }
];

const record = (
	of: string,
	kind: RecordKind,
	title: string | null,
	stage?: RecordStage
): EvalRecord => ({ of, kind, title, ...(stage && { stage }) });

/** What the cases of `gift`, `records` and `removal` speak of: each fits one open record of its person. */
const SPOKEN_OF: EvalRecord[] = [
	record('oskar', 'gift', 'Teleskop'),
	record('oskar', 'gift', 'Schlitten'),
	record('oskar', 'gift', 'Fussball'),
	record('leo', 'gift', 'Die unendliche Geschichte'),
	record('leo', 'gift', 'Lebkuchen'),
	record('theo', 'gift', 'Wooden train'),
	record('nora', 'gift', 'Teekanne'),
	record('jonas', 'gift', 'Wanderkarte'),
	record('lea', 'gift', 'Schal'),
	record('luca', 'gift', 'Puzzle'),
	record('emma', 'gift', 'Lampe'),
	record('clara', 'gift', 'Necklace'),
	record('nina', 'todo', 'Rezept schicken'),
	record('tim', 'plan', 'Hallenbad'),
	record('jonas', 'note', 'Hat eine Nussallergie'),
	record('lea', 'date', 'Tauftag'),
	record('sandra', 'date', null)
];

const moment = (of: string, on: string, body: string): EvalRecord => ({
	of,
	kind: 'moment',
	title: body,
	on
});

/** The member's own journal, for the cases of `slice15`. */
const MOMENTS: EvalRecord[] = [
	moment('emma', '2026-12-20', 'Mit Emma im Zoo gewesen'),
	moment('greta', '2026-12-05', 'Hike along the river with Greta'),
	moment('tim', '2026-12-14', 'Mit Tim Pizza gegessen'),
	moment('nora', '2026-11-28', 'Concert with Nora'),
	moment('rosa', '2026-12-12', 'Znacht bei Rosa, es gab Raclette'),
	moment('hans', '2026-12-20', 'Evening at the cinema with Hans'),
	moment('oskar', '2026-12-06', 'Schlitteln mit Oskar'),
	moment('sophie', '2026-12-10', 'Coffee with Sophie')
];

/** Everything else on record: the same titles at other people, more of the same kind, and some already done. */
const OTHER_RECORDS: EvalRecord[] = [
	record('elias', 'gift', 'Teleskop'),
	record('oskar', 'gift', 'Buch über Sterne', 'bought'),
	record('oskar', 'gift', 'Quartett', 'done'),
	record('theo', 'gift', 'Puzzle'),
	record('rosa', 'gift', 'Schal', 'done'),
	record('greta', 'gift', 'Lampe', 'bought'),
	record('sophie', 'todo', 'Rezept schicken'),
	record('nina', 'todo', 'Fotos schicken'),
	record('nina', 'todo', 'Buch zurückgeben', 'done'),
	record('hans', 'todo', 'Leiter ausleihen'),
	record('luca', 'plan', 'Hallenbad'),
	record('tim', 'plan', 'Kletterhalle'),
	record('tim', 'plan', 'Zirkus', 'done'),
	record('greta', 'plan', 'Wanderung am See'),
	record('luca', 'note', 'Hat eine Nussallergie'),
	record('jonas', 'note', 'Trinkt keinen Kaffee'),
	record('emma', 'note', 'Singt im Chor'),
	record('rosa', 'date', 'Namenstag'),
	record('vreni', 'date', 'Namenstag'),
	record('markus', 'date', null)
];

export const RECORDS: readonly EvalRecord[] = [...SPOKEN_OF, ...MOMENTS, ...OTHER_RECORDS];
