import { describe, expect, test } from 'bun:test';
import { checkQuickGift, checkQuickTodo, dueOnFor } from './quick-forms';

describe('dueOnFor', () => {
	test('today gives today', () => {
		expect(dueOnFor('today', '2050-06-15')).toBe('2050-06-15');
	});

	test('tomorrow gives the next day across a month end (2050-01-31 gives 2050-02-01)', () => {
		expect(dueOnFor('tomorrow', '2050-01-31')).toBe('2050-02-01');
	});

	test('within a week gives the seventh day after, across a year end', () => {
		expect(dueOnFor('week', '2050-12-28')).toBe('2051-01-04');
	});

	test('no day gives an empty value', () => {
		expect(dueOnFor('none', '2050-06-15')).toBe('');
	});
});

describe.each([
	['checkQuickGift', checkQuickGift],
	['checkQuickTodo', checkQuickTodo]
])('%s', (_name, check) => {
	test('a gift without a person is refused as person before the title is looked at', () => {
		expect(check({ contactId: '', title: '' })).toBe('person');
	});

	test('a title of spaces is refused as title', () => {
		expect(check({ contactId: 'c1', title: '   ' })).toBe('title');
	});

	test('a filled form passes', () => {
		expect(check({ contactId: 'c1', title: 'Teapot' })).toBeNull();
	});
});
