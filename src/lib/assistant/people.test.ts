import { describe, expect, it } from 'bun:test';
import {
	isCalled,
	matchName,
	peopleTheTextMayMean,
	resolvePerson,
	slips,
	type NameablePerson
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
const refs = new Map([
	['P1', 'a1'],
	['P2', 'a2'],
	['P3', 't1']
]);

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
	it('does not let a ref choose between two people the name fits', () => {
		expect(resolvePerson(people, refs, [], 'Anna', 'P2')).toEqual({
			status: 'open',
			said: 'Anna',
			candidateIds: ['a1', 'a2']
		});
	});

	it('takes the ref when the model named the person by their mention handle', () => {
		expect(resolvePerson(people, refs, [], 'AnnaMüller', 'P1')).toEqual({
			status: 'known',
			id: 'a1'
		});
	});

	it('takes the ref alone when the model gave no name', () => {
		expect(resolvePerson(people, refs, [], '', 'P3')).toEqual({ status: 'known', id: 't1' });
	});

	it('ignores a ref whose person does not fit the name, and matches the name instead', () => {
		expect(resolvePerson(people, refs, [], 'Tom', 'P1')).toEqual({
			status: 'known',
			id: 't1',
			written: 'Tom'
		});
	});

	it('ignores a ref the prompt never gave, or one for someone the member cannot see', () => {
		expect(resolvePerson(people, refs, [], 'Tom', 'P9')).toEqual({
			status: 'known',
			id: 't1',
			written: 'Tom'
		});
		const hidden = new Map([['P1', 'gone']]);
		expect(resolvePerson(people, hidden, [], 'Thomas', 'P1')).toEqual({
			status: 'known',
			id: 't1'
		});
	});

	it('leaves a name that fits two people open, with both as candidates', () => {
		expect(resolvePerson(people, refs, [], 'Anna', null)).toEqual({
			status: 'open',
			said: 'Anna',
			candidateIds: ['a1', 'a2']
		});
	});

	it('settles a name that fits two people by the one already picked in the text', () => {
		expect(resolvePerson(people, refs, ['a2'], 'Anna', null)).toEqual({
			status: 'known',
			id: 'a2',
			written: 'Anna',
			candidateIds: ['a1', 'a2']
		});
	});

	it('keeps a typed handle meaning the person picked for it, though two share it', () => {
		const twins = [person('m1', 'Anna', 'Muster'), person('m2', 'Anna', 'Muster')];
		expect(resolvePerson(twins, new Map(), ['m2'], '@AnnaMuster', null)).toEqual({
			status: 'known',
			id: 'm2',
			written: 'AnnaMuster',
			candidateIds: ['m1', 'm2']
		});
	});

	it('settles a corrected whole name and keeps what was written', () => {
		expect(resolvePerson(people, refs, [], 'Ana Keller', 'P1')).toEqual({
			status: 'known',
			id: 'a2',
			said: 'Ana Keller',
			candidateIds: ['a2', 'a1']
		});
	});

	it('settles two Annas by the link to the other person of the sentence', () => {
		const tie = { others: ['t1'], links: [{ a: 't1', b: 'a2' }] };
		expect(resolvePerson(people, refs, [], 'Anna', null, tie)).toEqual({
			status: 'known',
			id: 'a2',
			written: 'Anna',
			tied: true,
			candidateIds: ['a1', 'a2']
		});
	});

	it('leaves a name that fits nobody open without candidates', () => {
		expect(resolvePerson(people, refs, [], ' Lukas ', null)).toEqual({
			status: 'open',
			said: 'Lukas',
			candidateIds: []
		});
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
