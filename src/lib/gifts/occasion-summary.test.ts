import { describe, expect, test } from 'bun:test';
import { occasionSummary } from './occasion-summary';

const person = (done: number, assigned = 0, free = 0) => ({
	tally: { done, assigned, free }
});

describe('occasionSummary', () => {
	test('a person with a bought gift is ready', () => {
		expect(occasionSummary([person(1, 1, 2)])).toEqual({ people: 1, ready: 1, toBuy: 0 });
	});

	test('a person with ideas only is to buy', () => {
		expect(occasionSummary([person(0, 1), person(0, 0, 2)])).toEqual({
			people: 2,
			ready: 0,
			toBuy: 2
		});
	});

	test('nobody gives zeros', () => {
		expect(occasionSummary([])).toEqual({ people: 0, ready: 0, toBuy: 0 });
	});

	test('twelve people count with two digits', () => {
		const people = Array.from({ length: 12 }, (_, i) => person(i < 10 ? 1 : 0, 0, 1));
		expect(occasionSummary(people)).toEqual({ people: 12, ready: 10, toBuy: 2 });
	});
});
