import { describe, expect, it } from 'bun:test';
import {
	moveBirthdayRows,
	type BirthdayRow,
	type MovedBirthday,
	type ProfileBirthday
} from './birthday-move';

// Every line of the move table (docs/dev/02 §2.13.2); invented people and days only.

const name = (year: string | null) => (year ? `Other birthday: ${year}` : 'Other birthday');

const profile = (
	birthDate: string | null,
	birthDatePrecision: ProfileBirthday['birthDatePrecision'] = 'full',
	birthYearEstimate: string | null = null
): ProfileBirthday => ({ birthDate, birthDatePrecision, birthYearEstimate, birthdayMuted: false });

const row = (date: string, more: Partial<BirthdayRow> = {}): BirthdayRow => ({
	id: 'r1',
	date,
	label: null,
	recursYearly: true,
	remind: true,
	updatedAt: 10,
	...more
});

const born = (
	birthDate: string | null,
	birthDatePrecision: ProfileBirthday['birthDatePrecision'] = 'full',
	birthYearEstimate: string | null = null,
	birthdayMuted = false
): ProfileBirthday => ({ birthDate, birthDatePrecision, birthYearEstimate, birthdayMuted });

const other = (date: string, id = 'r1-profile', label = 'Other birthday') => ({
	id,
	label,
	date,
	recursYearly: true
});

const move = (p: ProfileBirthday, ...rows: BirthdayRow[]): MovedBirthday =>
	moveBirthdayRows(p, rows, name);

describe('moveBirthdayRows: the table', () => {
	it('no row leaves the profile as it is', () => {
		const p = profile('1984-03-12');
		expect(move(p)).toEqual({ profile: p, others: [] });
	});

	describe('a row with a year', () => {
		it.each([
			['empty', profile(null)],
			['equal', profile('1984-03-12')],
			['the same day without a year', profile('--03-12', 'month_day')],
			['the same year only', profile('1984', 'year')]
		])('over a profile %s: the row, nothing kept', (_, p) => {
			expect(move(p, row('1984-03-12'))).toEqual({ profile: born('1984-03-12'), others: [] });
		});

		it('over another full day: the row, the profile kept', () => {
			expect(move(profile('1985-07-01'), row('1984-03-12'))).toEqual({
				profile: born('1984-03-12'),
				others: [other('1985-07-01')]
			});
		});

		it('over another day without a year: the row, the profile kept', () => {
			expect(move(profile('--07-01', 'month_day'), row('1984-03-12'))).toEqual({
				profile: born('1984-03-12'),
				others: [other('--07-01')]
			});
		});

		it('over another year: the row; the year is kept on the row day and in the name', () => {
			expect(move(profile('1980', 'year'), row('1984-03-12'))).toEqual({
				profile: born('1984-03-12'),
				others: [other('--03-12', 'r1-profile', 'Other birthday: 1980')]
			});
		});

		it('over an estimate: the row, the estimate goes', () => {
			expect(move(profile(null, 'full', '1983'), row('1984-03-12'))).toEqual({
				profile: born('1984-03-12'),
				others: []
			});
		});
	});

	describe('a row without a year', () => {
		it.each([
			['empty', profile(null)],
			['the same day without a year', profile('--03-12', 'month_day')]
		])('over a profile %s: the row', (_, p) => {
			expect(move(p, row('--03-12'))).toEqual({
				profile: born('--03-12', 'month_day'),
				others: []
			});
		});

		it('over another day without a year: the row, the profile kept', () => {
			expect(move(profile('--07-01', 'month_day'), row('--03-12'))).toEqual({
				profile: born('--03-12', 'month_day'),
				others: [other('--07-01')]
			});
		});

		it('over a full profile on the same day: the profile', () => {
			expect(move(profile('1984-03-12'), row('--03-12'))).toEqual({
				profile: born('1984-03-12'),
				others: []
			});
		});

		it('over a full profile on another day: the row day with the profile year, the profile kept', () => {
			expect(move(profile('1984-07-01'), row('--03-12'))).toEqual({
				profile: born('1984-03-12'),
				others: [other('1984-07-01')]
			});
		});

		it('over a year only: day and year', () => {
			expect(move(profile('1984', 'year'), row('--03-12'))).toEqual({
				profile: born('1984-03-12'),
				others: []
			});
		});

		it('over an estimate: the day, the estimate beside it', () => {
			expect(move(profile(null, 'full', '1983'), row('--03-12'))).toEqual({
				profile: born('--03-12', 'month_day', '1983'),
				others: []
			});
		});
	});

	describe('29 February over a year without that day', () => {
		it('a year only: the day, the year as estimate, nothing kept', () => {
			expect(move(profile('1983', 'year'), row('--02-29'))).toEqual({
				profile: born('--02-29', 'month_day', '1983'),
				others: []
			});
		});

		it('a full profile on another day: the day, the year as estimate, the profile kept', () => {
			expect(move(profile('1983-05-03'), row('--02-29'))).toEqual({
				profile: born('--02-29', 'month_day', '1983'),
				others: [other('1983-05-03')]
			});
		});
	});

	it('a profile day without a year marked full gives no estimate', () => {
		expect(move(profile('--07-01', 'full'), row('--03-12'))).toEqual({
			profile: born('--03-12', 'month_day'),
			others: [other('--07-01')]
		});
	});

	it('an unreadable row: the profile stays, the row is kept', () => {
		expect(move(profile('1984-03-12'), row('1984-02-30'))).toEqual({
			profile: born('1984-03-12'),
			others: [other('1984-02-30', 'r1')]
		});
	});
});

describe('moveBirthdayRows: the rules beside the table', () => {
	it('one muted row is enough', () => {
		const moved = move(
			profile(null),
			row('1984-03-12', { id: 'a' }),
			row('--03-12', { id: 'b', remind: false })
		);
		expect(moved).toEqual({ profile: born('1984-03-12', 'full', null, true), others: [] });
	});

	it('a row with a year wins over a later one without, then the last changed one', () => {
		const moved = move(
			profile(null),
			row('1984-03-12', { id: 'old', updatedAt: 1 }),
			row('1986-09-09', { id: 'new', updatedAt: 5 }),
			row('--11-11', { id: 'latest', updatedAt: 9 })
		);
		expect(moved.profile).toEqual(born('1986-09-09'));
		expect(moved.others).toEqual([other('1984-03-12', 'old'), other('--11-11', 'latest')]);
	});

	it('a further row with the same value goes, one with another value stays', () => {
		const moved = move(
			profile(null),
			row('1984-03-12', { id: 'a', updatedAt: 3 }),
			row('--03-12', { id: 'b' }),
			row('--04-01', { id: 'c' })
		);
		expect(moved.others).toEqual([other('--04-01', 'c')]);
	});

	it('a row with its own text moves and stays as a custom date with its text', () => {
		const moved = move(profile(null), row('1984-03-12', { label: 'Name day too' }));
		expect(moved).toEqual({
			profile: born('1984-03-12'),
			others: [other('1984-03-12', 'r1', 'Name day too')]
		});
	});

	it('a row not every year moves muted and stays as a one-time date', () => {
		const moved = move(profile(null), row('1984-03-12', { recursYearly: false }));
		expect(moved).toEqual({
			profile: born('1984-03-12', 'full', null, true),
			others: [{ ...other('1984-03-12', 'r1'), recursYearly: false }]
		});
	});

	it('no second entry when another row already holds the profile value', () => {
		const moved = move(
			profile('1985-07-01'),
			row('1984-03-12', { id: 'a', updatedAt: 9 }),
			row('1985-07-01', { id: 'b', updatedAt: 1 })
		);
		expect(moved.others).toEqual([other('1985-07-01', 'b')]);
	});

	it('the profile value is named in the given language', () => {
		const moved = moveBirthdayRows(profile('1980', 'year'), [row('1984-03-12')], (year) =>
			year ? `Anderer Geburtstag: ${year}` : 'Anderer Geburtstag'
		);
		expect(moved.others).toEqual([other('--03-12', 'r1-profile', 'Anderer Geburtstag: 1980')]);
	});
});
