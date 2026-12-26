import { describe, expect, it } from 'bun:test';
import {
	calledBy,
	isCalled,
	matchName,
	peopleNamedIn,
	peopleTheTextMayMean,
	resolvePerson,
	slips,
	type NameablePerson,
	isNewPersonId,
	isProposedNew,
	newPersonId,
	newPersonName
} from './people';

const person = (
	id: string,
	first: string,
	last: string | null,
	extra: Partial<NameablePerson> = {}
) => ({
	id,
	displayName: last ? `${first} ${last}` : first,
	firstName: first,
	lastName: last,
	nickname: null,
	formerName: null,
	...extra
});

const annaM = person('a1', 'Anna', 'Müller');
const annaK = person('a2', 'Anna', 'Keller');
const tom = person('t1', 'Thomas', 'Brunner', { nickname: 'Tom' });
const people = [annaM, annaK, tom];

describe('isCalled', () => {
	it('knows a person by first, last, nick and full name, folded', () => {
		for (const said of ['Anna', 'anna müller', 'Mueller', 'ANNA MULLER'])
			expect(isCalled(annaM, said)).toBe(true);
		expect(isCalled(tom, 'Tom')).toBe(true);
		expect(isCalled(tom, 'Tom Brunner')).toBe(true);
	});

	it('knows nobody by an empty name or by someone else’s', () => {
		expect(isCalled(annaM, '')).toBe(false);
		expect(isCalled(annaM, '  ')).toBe(false);
		expect(isCalled(annaM, 'Keller')).toBe(false);
	});

	it('knows a person by the mention handle, first and last name run together, with or without its @', () => {
		expect(isCalled(annaM, 'AnnaMüller')).toBe(true);
		expect(isCalled(annaM, '@AnnaMuller')).toBe(true);
		expect(isCalled(tom, 'TomBrunner')).toBe(true);
		expect(isCalled(annaM, 'AnnaKeller')).toBe(false);
		expect(isCalled(annaM, '@')).toBe(false);
	});

	it('knows a woman by the name she had before', () => {
		expect(isCalled(person('b', 'Eva', 'Roth', { formerName: 'Weber' }), 'Eva Weber')).toBe(true);
	});
});

describe('resolvePerson', () => {
	it('leaves a name that fits two people open, with both as candidates', () => {
		expect(resolvePerson(people, [], 'Anna')).toEqual({
			status: 'open',
			said: 'Anna',
			candidateIds: ['a1', 'a2']
		});
	});

	it('settles a name that fits two people by the one already picked in the text', () => {
		expect(resolvePerson(people, ['a2'], 'Anna')).toEqual({
			status: 'known',
			id: 'a2',
			written: 'Anna',
			candidateIds: ['a1', 'a2']
		});
	});

	it('keeps a typed handle meaning the person picked for it, though two share it', () => {
		const twins = [person('m1', 'Anna', 'Muster'), person('m2', 'Anna', 'Muster')];
		expect(resolvePerson(twins, ['m2'], '@AnnaMuster')).toEqual({
			status: 'known',
			id: 'm2',
			written: 'AnnaMuster',
			candidateIds: ['m1', 'm2']
		});
	});

	it('settles a corrected whole name and keeps what was written', () => {
		expect(resolvePerson(people, [], 'Ana Keller')).toEqual({
			status: 'known',
			id: 'a2',
			said: 'Ana Keller',
			candidateIds: ['a2', 'a1']
		});
	});

	it('settles two Annas by the link to the other person of the sentence', () => {
		const tie = { others: ['t1'], links: [{ a: 't1', b: 'a2' }] };
		expect(resolvePerson(people, [], 'Anna', tie)).toEqual({
			status: 'known',
			id: 'a2',
			written: 'Anna',
			tied: true,
			candidateIds: ['a1', 'a2']
		});
	});

	it('leaves a name that fits nobody open without candidates', () => {
		expect(resolvePerson(people, [], ' Lukas ')).toEqual({
			status: 'open',
			said: 'Lukas',
			candidateIds: []
		});
	});
});

describe('peopleNamedIn', () => {
	const roster = [annaM, annaK, tom, person('s1', 'Stefan', 'Garten')];
	const named = (text: string, picked: string[] = []) => peopleNamedIn(roster, text, picked);

	it('finds first, nick, whole and run-together names in the text’s order, each person once', () => {
		expect(named('Mit Tom und @AnnaKeller, Thomas kochte.')).toEqual([
			{ name: 'Tom', id: 't1' },
			{ name: 'AnnaKeller', id: 'a2' }
		]);
		expect(named('Anna Müller war da')).toEqual([{ name: 'Anna Müller', id: 'a1' }]);
		expect(named('Stefans Fest')).toEqual([{ name: 'Stefans', id: 's1' }]);
	});

	it('takes no last name alone and no word in small letters for a person', () => {
		expect(named('Znacht im Garten, tom tom')).toEqual([]);
		expect(named('')).toEqual([]);
	});

	it('leaves a name two people share out, unless one of them is picked', () => {
		expect(named('Kaffee mit Anna')).toEqual([]);
		expect(named('Kaffee mit Anna', ['a2'])).toEqual([{ name: 'Anna', id: 'a2' }]);
		expect(named('Kaffee mit Anna', ['a1', 'a2'])).toEqual([]);
	});
});

describe('peopleTheTextMayMean', () => {
	const lena = person('l1', 'Lena', 'Huber');
	const al = person('x1', 'Al', 'Zed');
	const roster = [annaM, annaK, tom, lena, al];
	const ids = (text: string, named: string[] = []) =>
		peopleTheTextMayMean(roster, text, named).map((p) => p.id);

	it('keeps whoever a word of the text names, by any of their names, folded', () => {
		expect(ids('Kaffee mit Anna')).toEqual(['a1', 'a2']);
		expect(ids('Frau MUELLER kommt')).toEqual(['a1']);
		expect(ids('Tom zieht um')).toEqual(['t1']);
		expect(ids('brunner')).toEqual(['t1']);
	});

	it('keeps a name in its genitive, but a short one only whole', () => {
		expect(ids('Annas Fest und Lena’s Kuchen')).toEqual(['a1', 'a2', 'l1']);
		expect(ids('Also kein Al-Fresco')).toEqual(['x1']);
		expect(ids('Als es regnete')).toEqual([]);
	});

	it('drops a word that merely begins like a name', () => {
		expect(ids('Wir evaluieren den Tomatensalat')).toEqual([]);
		expect(ids('Lenard kommt')).toEqual([]);
	});

	it('keeps the people already linked though the text does not name them', () => {
		expect(ids('zu ihrem Geburtstagsfest', ['l1', 'unknown'])).toEqual(['l1']);
	});

	it('keeps nobody for a text that names nobody, or an empty one', () => {
		expect(ids('Lieferung in 2–3 Werktagen. Rückgabe kostenlos.')).toEqual([]);
		expect(ids('')).toEqual([]);
	});
});

describe('slips', () => {
	it.each([
		['muster', 'muster', 0],
		['mustr', 'muster', 1],
		['calra', 'clara', 1],
		['', 'eva', 3],
		['abc', 'xyz', 3]
	])('counts %p to %p as %p', (a, b, count) => {
		expect(slips(a, b)).toBe(count);
	});
});

describe('matchName', () => {
	const clara = person('c', 'Clara', 'Muster');
	const sophie = person('s', 'Sophie', 'Wyss');
	const hans = person('h', 'Hans', 'Graf');
	const eva = person('e', 'Eva', 'Roth', { formerName: 'Weber' });
	const mia = person('m1', 'Mia', 'Frei');
	const roster = [clara, sophie, hans, eva, mia];
	const open = (candidateIds: string[]) => ({ status: 'open' as const, candidateIds });
	const known = (id: string) => ({ status: 'known' as const, id, corrected: false });
	const corrected = (id: string) => ({ status: 'known' as const, id, corrected: true });

	it.each([
		['a whole name with swapped and missing letters', 'Calra Mustr', corrected('c')],
		['a first name with a slip stays a choice', 'Calra', open(['c'])],
		['ph and f sound the same, a first name alone still a choice', 'Sofie', open(['s'])],
		['a whole name that only sounds different', 'Sofie Wyss', corrected('s')],
		['a doubled letter is no slip', 'Clarra Muster', corrected('c')],
		['a three-letter name takes no slip', 'Eve', open([])],
		['a three-letter name takes no swap', 'Mai', open([])],
		['a genitive', 'Claras', known('c')],
		['a genitive with an apostrophe', 'Hans’s', known('h')],
		['a name ending in s', 'Hans', known('h')],
		['a former name', 'Eva Weber', known('e')],
		['a former name with a slip', 'Eva Webr', corrected('e')],
		['two slips in five letters are too many', 'Clxyz', open([])],
		['a stranger', 'Zorro Quast', open([])],
		['nothing', '  ', open([])]
	])('%s: %p', (_rule, said, expected) => {
		expect(matchName(roster, said)).toEqual(expected);
	});

	it('leaves a whole name equally near two people open, never the first', () => {
		const two = [person('1', 'Clara', 'Muster'), person('2', 'Clara', 'Mustel')];
		expect(matchName(two, 'Clara Muste')).toEqual(open(['1', '2']));
	});

	it('prefers the nearer of two', () => {
		const two = [person('1', 'Clara', 'Mustel'), person('2', 'Clara', 'Muster')];
		expect(matchName(two, 'Calra Muster')).toEqual(corrected('2'));
	});

	it('offers five near candidates at most', () => {
		const six = ['1', '2', '3', '4', '5', '6'].map((id) => person(id, 'Clara', `Muster${id}`));
		expect(matchName(six, 'Clare')).toEqual(open(['1', '2', '3', '4', '5']));
	});

	it('leaves a name open when both or neither are linked to the other person', () => {
		const tie = { others: ['t1'], links: [] };
		expect(matchName([annaM, annaK], 'Anna', tie)).toEqual(open(['a1', 'a2']));
		const both = {
			others: ['t1'],
			links: [
				{ a: 'a1', b: 't1' },
				{ a: 't1', b: 'a2' }
			]
		};
		expect(matchName([annaM, annaK], 'Anna', both)).toEqual(open(['a1', 'a2']));
	});
});

describe('a new person', () => {
	it('is named by the folded name, the same however it is written', () => {
		expect(newPersonId('Yara Stein')).toBe(newPersonId('@yara  stein'));
		expect(isNewPersonId(newPersonId('Yara Stein'))).toBe(true);
		expect(isNewPersonId('01HZX')).toBe(false);
	});

	it('takes the first word as first name and the rest as last name, capitalised when typed low', () => {
		expect(newPersonName('yara van der Stein')).toEqual({
			firstName: 'Yara',
			lastName: 'van der Stein'
		});
		expect(newPersonName('Yara')).toEqual({ firstName: 'Yara', lastName: '' });
		expect(newPersonName("Yara Stein's")).toEqual({ firstName: 'Yara', lastName: 'Stein' });
	});

	it('is proposed outright only for a whole name nobody is near to', () => {
		const open = (said: string, candidateIds: string[] = []) => ({
			status: 'open' as const,
			said,
			candidateIds
		});
		expect(isProposedNew(open('Yara Stein'))).toBe(true);
		expect(isProposedNew(open('Yara'))).toBe(false);
		expect(isProposedNew(open('Yara Stein', ['a']))).toBe(false);
		expect(isProposedNew({ status: 'known', id: 'a' })).toBe(false);
	});
});

describe('calledBy', () => {
	const candidates = [{ id: 'lea', firstName: 'Lea' }];

	it('calls a new person by the first word of the name they are added under', () => {
		expect(calledBy('new:yara stein', { 'new:yara stein': 'Yara Stein' }, candidates)).toBe('Yara');
	});

	it('calls somebody on record by their first name, else by their name, else by id', () => {
		expect(calledBy('lea', { lea: 'Lea Brunner' }, candidates)).toBe('Lea');
		expect(calledBy('tom', { tom: 'Tom Muster' }, candidates)).toBe('Tom Muster');
		expect(calledBy('ghost', {}, candidates)).toBe('ghost');
	});
});
