import { describe, expect, test } from 'bun:test';
import { occasionSummary } from './occasion-summary';

const person = (contactName: string, done: number, assigned = 0, free = 0) => ({
	contactName,
	tally: { done, assigned, free }
});

describe('occasionSummary', () => {
	test('a person with a bought gift is ready', () => {
		expect(occasionSummary([person('Ada', 1, 1, 2)])).toEqual({
			people: 1,
			ready: 1,
			toBuy: 0,
			nothing: 0,
			firstWithNothing: null
		});
	});

	test('a person with ideas only is to buy', () => {
		expect(occasionSummary([person('Ada', 0, 1), person('Ben', 0, 0, 2)])).toEqual({
			people: 2,
			ready: 0,
			toBuy: 2,
			nothing: 0,
			firstWithNothing: null
		});
	});

	test('a person without any gift has nothing and is named first', () => {
		expect(occasionSummary([person('Ada', 1), person('Cleo', 0), person('Ben', 0, 0, 0)])).toEqual({
			people: 3,
			ready: 1,
			toBuy: 0,
			nothing: 2,
			firstWithNothing: 'Cleo'
		});
	});

	test('nobody gives zeros and no name', () => {
		expect(occasionSummary([])).toEqual({
			people: 0,
			ready: 0,
			toBuy: 0,
			nothing: 0,
			firstWithNothing: null
		});
	});

	test('twelve people count with two digits', () => {
		const people = Array.from({ length: 12 }, (_, i) => person(`P${i}`, i < 10 ? 1 : 0, 0, 1));
		expect(occasionSummary(people)).toMatchObject({ people: 12, ready: 10, toBuy: 2, nothing: 0 });
	});
});
