import { describe, expect, test } from 'bun:test';
import {
	birthdayKnown,
	checkQuickGift,
	checkQuickPerson,
	checkQuickTodo,
	dueOnFor,
	giftWhenFields
} from './quick-forms';

// Known from a date row only, the profile empty (docs/dev/02 §2.13.2).
const born = (recordedBirth: string | null) => ({ birthDate: null, recordedBirth });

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
	['checkQuickGift', 'gift', checkQuickGift],
	['checkQuickTodo', 'to-do', checkQuickTodo]
])('%s', (_name, what, check) => {
	test(`a ${what} without a person is refused as person before the title is looked at`, () => {
		expect(check({ contactId: '', title: '' })).toBe('person');
	});

	test('a title of spaces is refused as title', () => {
		expect(check({ contactId: 'c1', title: '   ' })).toBe('title');
	});

	test('a filled form passes', () => {
		expect(check({ contactId: 'c1', title: 'Teapot' })).toBeNull();
	});
});

describe('checkQuickPerson', () => {
	const entry = { firstName: 'Ada', lastName: '', description: '' };

	test('a first name of spaces is refused', () => {
		expect(checkQuickPerson({ ...entry, firstName: '   ', lastName: 'Amsler' })).toBe('firstName');
	});

	test('a first name alone, spaces aside, is refused until there is something to know them by', () => {
		expect(checkQuickPerson({ ...entry, lastName: ' ', description: ' ' })).toBe('knowThemBy');
	});

	test('a first name with a last name passes', () => {
		expect(checkQuickPerson({ ...entry, lastName: 'Amsler' })).toBeNull();
	});

	test('a first name with a line about them passes', () => {
		expect(checkQuickPerson({ ...entry, description: 'met at the lake' })).toBeNull();
	});
});

describe('giftWhenFields', () => {
	const TODAY = '2050-06-15';

	test('any time posts no when', () => {
		expect(giftWhenFields('any', born('2040-03-14'), TODAY)).toEqual({});
	});

	test('Christmas is the coming Christmas Eve', () => {
		expect(giftWhenFields('christmas', undefined, TODAY)).toEqual({
			whenKind: 'on_date',
			whenOn: '2050-12-24'
		});
	});

	test('Christmas after Christmas Eve is next year’s', () => {
		expect(giftWhenFields('christmas', undefined, '2050-12-25')).toMatchObject({
			whenOn: '2051-12-24'
		});
	});

	test('a birthday with a year is the birthday at the next age', () => {
		expect(giftWhenFields('birthday', born('2040-03-14'), TODAY)).toEqual({
			whenKind: 'at_age',
			whenAge: '11'
		});
		expect(giftWhenFields('birthday', born('2040-06-15'), TODAY)).toMatchObject({ whenAge: '10' });
	});

	test('a birthday without a year is its next day', () => {
		expect(giftWhenFields('birthday', born('--03-14'), TODAY)).toEqual({
			whenKind: 'on_date',
			whenOn: '2051-03-14'
		});
	});

	test('a first day of life has no age yet to name, so its next day', () => {
		expect(giftWhenFields('birthday', born(TODAY), TODAY)).toEqual({
			whenKind: 'on_date',
			whenOn: TODAY
		});
	});
});

describe('birthdayKnown', () => {
	test.each([
		['2040-03-14', true],
		['--03-14', true],
		['2040', false],
		[null, false]
	])('%s', (recordedBirth, known) => {
		expect(birthdayKnown(born(recordedBirth), '2050-06-15')).toBe(known);
	});

	test('nobody picked yet has none', () => {
		expect(birthdayKnown(undefined, '2050-06-15')).toBe(false);
	});
});
