import { describe, expect, it } from 'bun:test';
import { storedBirth } from './stored-birth';

// The one write of a birth date (docs/dev/03 §3.4): which columns each precision sets, and which it leaves out.

describe('storedBirth', () => {
	it('puts an estimate into its own column and empties the date', () => {
		expect(storedBirth({ birthDate: '1987', birthDatePrecision: 'age' })).toEqual({
			birthDate: null,
			birthDatePrecision: 'full',
			birthYearEstimate: '1987'
		});
	});

	it.each([
		['a full date', '1987-04-05', 'full'],
		['a year', '1987', 'year'],
		['no date', null, 'full']
	] as const)('clears the estimate for %s', (_, birthDate, birthDatePrecision) => {
		expect(storedBirth({ birthDate, birthDatePrecision })).toEqual({
			birthDate,
			birthDatePrecision,
			birthYearEstimate: null
		});
	});

	it('leaves the estimate out of the write for a day without a year', () => {
		const written = storedBirth({ birthDate: '--04-05', birthDatePrecision: 'month_day' });
		expect(Object.keys(written)).toEqual(['birthDate', 'birthDatePrecision']);
	});
});
