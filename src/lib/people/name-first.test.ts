import { describe, expect, it } from 'bun:test';
import { matchedByName, nameFirst, splitByName, type NamedPerson } from './name-first';

const named = (firstName: string, lastName: string, over: Partial<NamedPerson> = {}) => ({
	displayName: `${firstName} ${lastName}`.trim(),
	firstName,
	lastName: lastName || null,
	...over
});
const order = (people: NamedPerson[], query: string) =>
	nameFirst(people, query).map((p) => p.displayName);

describe('nameFirst', () => {
	it('puts a person matched by name before those matched by anything else', () => {
		const beat = { ...named('Beat', 'Amsler'), description: 'Annas Bruder' };
		expect(order([beat, named('Anna', 'Zeller')], 'anna')).toEqual(['Anna Zeller', 'Beat Amsler']);
	});

	it('orders the names: whole, start of a name, start of a further word, inside a word, none', () => {
		const people = [
			named('Beat', 'Amsler'),
			named('Johanna', 'Frei'),
			named('Eva Anna', 'Graf'),
			named('Annabelle', 'Huber'),
			named('Anna', 'Zeller')
		];
		expect(order(people, 'anna')).toEqual([
			'Anna Zeller',
			'Annabelle Huber',
			'Eva Anna Graf',
			'Johanna Frei',
			'Beat Amsler'
		]);
	});

	it('counts the last name and the nickname like the first name', () => {
		const people = [
			named('Beat', 'Amsler'),
			named('Rosmarie', 'Kunz', { nickname: 'Anni' }),
			named('Urs', 'Annen')
		];
		expect(order(people, 'anni')).toEqual(['Rosmarie Kunz', 'Beat Amsler', 'Urs Annen']);
		expect(order(people, 'annen')[0]).toBe('Urs Annen');
	});

	it('counts a former name as a name, after the names in use', () => {
		const people = [
			named('Beat', 'Amsler'),
			named('Franziska', 'Abt', { formerName: 'Widmer' }),
			named('Paul', 'Widmer')
		];
		expect(order(people, 'widmer')).toEqual(['Paul Widmer', 'Franziska Abt', 'Beat Amsler']);
	});

	it('takes several words in any order, and all of them have to be in the names', () => {
		const people = [
			named('Anna', 'Keller', { nickname: null }),
			named('Meinrad', 'Anner'),
			named('Anna', 'Meier')
		];
		expect(order(people, 'anna mei')).toEqual(['Anna Meier', 'Anna Keller', 'Meinrad Anner']);
		expect(order(people, 'mei anna')[0]).toBe('Anna Meier');
		expect(matchedByName(people[0]!, 'anna mei')).toBe(false);
	});

	it('starts a word after a hyphen or an apostrophe too', () => {
		const people = [named('Marlena', 'Abt'), named('Anna-Lena', 'Roth')];
		expect(order(people, 'lena')).toEqual(['Anna-Lena Roth', 'Marlena Abt']);
		const former = [named('Karabtina', 'Kunz'), named('Eva', 'Graf', { formerName: "O'Rabtin" })];
		expect(order(former, 'rabt')).toEqual(['Eva Graf', 'Karabtina Kunz']);
	});

	it('reads the words typed as the index does, whatever stands between them', () => {
		const people = [named('Beat', 'Amsler'), named('Anna', 'Meier')];
		for (const query of ['Meier, Anna', 'anna  meier', '"anna"', 'anna/meier'])
			expect(order(people, query)[0]).toBe('Anna Meier');
		expect(matchedByName(named('Anna', 'Meier'), 'Meier, Anna')).toBe(true);
	});

	it('ignores case and accents, a decomposed one too', () => {
		const people = [named('Beat', 'Amsler'), named('Jürg', 'Bänziger')];
		expect(order(people, 'BANZ')[0]).toBe('Jürg Bänziger');
		expect(order(people, `ju${String.fromCharCode(0x308)}rg`)[0]).toBe('Jürg Bänziger');
	});

	it('keeps equals in the order they came', () => {
		const people = [named('Anna', 'Zeller'), named('Anna', 'Abt'), named('Anna', 'Meier')];
		expect(order(people, 'anna')).toEqual(['Anna Zeller', 'Anna Abt', 'Anna Meier']);
	});

	it('changes nothing for an empty query and leaves the given list alone', () => {
		const people = [named('Beat', 'Amsler'), named('Anna', 'Zeller')];
		expect(order(people, '  ')).toEqual(['Beat Amsler', 'Anna Zeller']);
		nameFirst(people, 'anna');
		expect(people.map((p) => p.displayName)).toEqual(['Beat Amsler', 'Anna Zeller']);
	});
});

describe('matchedByName', () => {
	it('is true for a match in a name, wherever in the word', () => {
		expect(matchedByName(named('Johanna', 'Frei'), 'anna')).toBe(true);
	});

	it('is false for a query only the description or the job holds', () => {
		const beat = { ...named('Beat', 'Amsler'), description: 'Annas Bruder', jobTitle: 'Koch' };
		expect(matchedByName(beat, 'anna')).toBe(false);
		expect(matchedByName(beat, 'koch')).toBe(false);
	});

	it('looks punctuation up as typed', () => {
		expect(matchedByName(named('Anna-Lena', 'Roth'), '-')).toBe(true);
		expect(matchedByName(named('Beat', 'Amsler'), '-')).toBe(false);
	});
});

describe('splitByName', () => {
	const people = [named('Beat', 'Amsler'), named('Johanna', 'Frei'), named('Anna', 'Zeller')];

	it('parts those a name explains from the others, each in the order they came', () => {
		const { named: byName, others } = splitByName(people, 'anna');
		expect(byName.map((p) => p.displayName)).toEqual(['Johanna Frei', 'Anna Zeller']);
		expect(others.map((p) => p.displayName)).toEqual(['Beat Amsler']);
	});

	it('has no others while nothing is typed', () => {
		expect(splitByName(people, ' ')).toEqual({ named: people, others: [] });
	});
});
