import { describe, expect, it } from 'bun:test';
import { isCalled, resolvePerson, type NameablePerson } from './people';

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

	it('knows a woman by the name she had before', () => {
		expect(isCalled(person('b', 'Eva', 'Roth', { formerName: 'Weber' }), 'Eva Weber')).toBe(true);
	});
});

describe('resolvePerson', () => {
	it('takes the ref when the name it came with fits', () => {
		expect(resolvePerson(people, refs, [], 'Anna', 'P2')).toEqual({ status: 'known', id: 'a2' });
	});

	it('takes the ref alone when the model gave no name', () => {
		expect(resolvePerson(people, refs, [], '', 'P3')).toEqual({ status: 'known', id: 't1' });
	});

	it('ignores a ref whose person does not fit the name, and matches the name instead', () => {
		expect(resolvePerson(people, refs, [], 'Tom', 'P1')).toEqual({ status: 'known', id: 't1' });
	});

	it('ignores a ref the prompt never gave, or one for someone the member cannot see', () => {
		expect(resolvePerson(people, refs, [], 'Tom', 'P9')).toEqual({ status: 'known', id: 't1' });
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
			id: 'a2'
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
