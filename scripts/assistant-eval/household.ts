import type { NameablePerson } from '../../src/lib/assistant/people';

// An invented household of realistic size: every name, birthday and link here is made up.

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
