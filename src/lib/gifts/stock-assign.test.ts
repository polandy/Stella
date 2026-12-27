import { describe, expect, it } from 'bun:test';
import type { PartialDate } from '../dates/partial-date';
import { holdersOf, stockWhen, stockWhenOf, withoutOccasion, type StockWhen } from './stock-assign';

// The occasion a piece from the stock is assigned for (docs/dev/02 §2.25.17), as the gift's when.

const full = (value: string): PartialDate => ({ value, precision: 'full' });
const monthDay = (value: string): PartialDate => ({ value, precision: 'month_day' });

describe('stockWhen', () => {
	it('names the next birthday by the age it brings when the year is known', () => {
		expect(stockWhen('birthday', full('2019-02-14'), '2026-12-20')).toEqual({
			when: { kind: 'at_age', age: 8 },
			on: '2027-02-14'
		});
	});

	it('takes this year’s birthday while it is still ahead, today included', () => {
		expect(stockWhen('birthday', full('2019-12-20'), '2026-12-20')).toEqual({
			when: { kind: 'at_age', age: 7 },
			on: '2026-12-20'
		});
		expect(stockWhen('birthday', full('2019-12-21'), '2026-12-20')?.on).toBe('2026-12-21');
	});

	it('names the day itself when only the month and day are known', () => {
		expect(stockWhen('birthday', monthDay('--03-02'), '2026-12-20')).toEqual({
			when: { kind: 'on_date', on: '2027-03-02' },
			on: '2027-03-02'
		});
	});

	it('has no birthday to offer without a day of birth', () => {
		expect(stockWhen('birthday', null, '2026-12-20')).toBeNull();
		expect(stockWhen('birthday', { value: '2019', precision: 'year' }, '2026-12-20')).toBeNull();
	});

	it('takes the coming Christmas Eve, today included, then next year’s', () => {
		const christmas: StockWhen = { when: { kind: 'on_date', on: '2026-12-24' }, on: '2026-12-24' };
		expect(stockWhen('christmas', null, '2026-12-20')).toEqual(christmas);
		expect(stockWhen('christmas', full('2019-02-14'), '2026-12-24')).toEqual(christmas);
		expect(stockWhen('christmas', null, '2026-12-25')?.on).toBe('2027-12-24');
	});

	it('stores now as no when', () => {
		expect(stockWhen('now', full('2019-02-14'), '2026-12-20')).toEqual({ when: null, on: null });
	});
});

describe('stockWhenOf', () => {
	// The profile is empty: the birthday is only a date row (docs/dev/02 §2.13.2).
	const born = (recordedBirth: string | null) => ({ birthDate: null, recordedBirth });

	it('names the birthday on record of the one person picked', () => {
		expect(stockWhenOf('birthday', born('2019-02-14'), '2026-12-20')).toEqual({
			when: { kind: 'at_age', age: 8 },
			on: '2027-02-14'
		});
		expect(stockWhenOf('birthday', born('--01-12'), '2026-12-20')?.on).toBe('2027-01-12');
	});

	it('names no birthday for nobody, nor without a day on record', () => {
		expect(stockWhenOf('birthday', undefined, '2026-12-20')).toBeNull();
		expect(stockWhenOf('birthday', born(null), '2026-12-20')).toBeNull();
		expect(stockWhenOf('birthday', born('1950'), '2026-12-20')).toBeNull();
	});
});

describe('withoutOccasion', () => {
	const people = [
		{ id: 'mia', recordedBirth: '2019-02-14' },
		{ id: 'noah', recordedBirth: '--01-12' },
		{ id: 'lea', recordedBirth: null },
		{ id: 'opa', recordedBirth: '1950' }
	];

	it('names those with no birthday day when the birthday is chosen', () => {
		expect(withoutOccasion('birthday', people, '2026-12-20').map((p) => p.id)).toEqual([
			'lea',
			'opa'
		]);
	});

	it('names nobody for Christmas or now, nor for nobody picked', () => {
		expect(withoutOccasion('christmas', people, '2026-12-20')).toEqual([]);
		expect(withoutOccasion('now', people, '2026-12-20')).toEqual([]);
		expect(withoutOccasion('birthday', [], '2026-12-20')).toEqual([]);
	});
});

describe('holdersOf', () => {
	it('names whoever holds a piece not yet given, each once', () => {
		expect(
			holdersOf([
				{ contactId: 'ben', state: 'bought' },
				{ contactId: 'mia', state: 'given' },
				{ contactId: 'ben', state: 'idea' }
			])
		).toEqual(['ben']);
	});

	it('names nobody for no pieces', () => {
		expect(holdersOf([])).toEqual([]);
	});
});
