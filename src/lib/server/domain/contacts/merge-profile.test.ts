import { describe, expect, it } from 'bun:test';
import { mergeProfiles, type MergeableProfile } from './merge-profile';

const empty: MergeableProfile = {
	firstName: null,
	lastName: null,
	nickname: null,
	prefix: null,
	suffix: null,
	formerName: null,
	gender: null,
	pronouns: null,
	description: null,
	avatarPhotoId: null,
	birthDate: null,
	birthDatePrecision: 'full',
	isDeceased: false,
	deathDate: null,
	jobTitle: null,
	company: null,
	howWeMet: null,
	metDate: null,
	metPlace: null,
	withoutLastNameAt: null
};

const profile = (over: Partial<MergeableProfile>): MergeableProfile => ({ ...empty, ...over });

describe('mergeProfiles', () => {
	it('fills what the survivor leaves blank', () => {
		const merged = mergeProfiles(
			profile({ firstName: 'Hans' }),
			profile({ firstName: 'Hansueli', lastName: 'Müller', jobTitle: 'Schreiner' })
		);

		expect(merged.firstName).toBe('Hans'); // the survivor's own answer stands
		expect(merged.lastName).toBe('Müller');
		expect(merged.jobTitle).toBe('Schreiner');
	});

	it('takes the birth date and its precision as one, never one from each', () => {
		// Half of each would claim a day nobody entered (docs/dev/03 §3.4).
		const merged = mergeProfiles(
			profile({ birthDate: null, birthDatePrecision: 'year' }),
			profile({ birthDate: '--04-23', birthDatePrecision: 'month_day' })
		);

		expect(merged).toMatchObject({ birthDate: '--04-23', birthDatePrecision: 'month_day' });
	});

	it('keeps the survivor birth date and precision untouched when it has one', () => {
		const merged = mergeProfiles(
			profile({ birthDate: '1955-11-02', birthDatePrecision: 'full' }),
			profile({ birthDate: '1955', birthDatePrecision: 'year' })
		);

		expect(merged).toMatchObject({ birthDate: '1955-11-02', birthDatePrecision: 'full' });
	});

	it('replaces an age or year estimate with the whole birth date of the record merged away', () => {
		for (const birthDatePrecision of ['age', 'year'] as const) {
			const merged = mergeProfiles(
				profile({ birthDate: '1986', birthDatePrecision }),
				profile({ birthDate: '1984-04-23', birthDatePrecision: 'full' })
			);

			expect(merged).toMatchObject({ birthDate: '1984-04-23', birthDatePrecision: 'full' });
		}
	});

	it('replaces an estimated age with a birthday without a year, guessing no year', () => {
		const merged = mergeProfiles(
			profile({ birthDate: '1986', birthDatePrecision: 'age' }),
			profile({ birthDate: '--04-23', birthDatePrecision: 'month_day' })
		);

		expect(merged).toMatchObject({ birthDate: '--04-23', birthDatePrecision: 'month_day' });
	});

	it('joins a recorded birth year with the birthday without a year of the other', () => {
		const merged = mergeProfiles(
			profile({ birthDate: '1955', birthDatePrecision: 'year' }),
			profile({ birthDate: '--04-23', birthDatePrecision: 'month_day' })
		);

		expect(merged).toMatchObject({ birthDate: '1955-04-23', birthDatePrecision: 'full' });
	});

	it('takes 29 February alone where the recorded year has none', () => {
		const leapDay = profile({ birthDate: '--02-29', birthDatePrecision: 'month_day' });
		const inYear = (birthDate: string) =>
			mergeProfiles(profile({ birthDate, birthDatePrecision: 'year' }), leapDay);

		expect(inYear('1955')).toMatchObject({ birthDate: '--02-29', birthDatePrecision: 'month_day' });
		expect(inYear('1956')).toMatchObject({ birthDate: '1956-02-29', birthDatePrecision: 'full' });
	});

	it('keeps the survivor estimate when the other names no day either', () => {
		for (const birthDatePrecision of ['age', 'year'] as const) {
			const merged = mergeProfiles(
				profile({ birthDate: '1986', birthDatePrecision: 'age' }),
				profile({ birthDate: '1984', birthDatePrecision })
			);

			expect(merged).toMatchObject({ birthDate: '1986', birthDatePrecision: 'age' });
		}
	});

	const yearless = profile({ birthDate: '--05-05', birthDatePrecision: 'month_day' });

	it.each([
		['1981-05-05', 'full'],
		['1981', 'year'],
		// Another day: the survivor's day stands, only the year joins it.
		['1981-04-23', 'full']
	] as const)(
		'puts the recorded year of %s on the survivor day',
		(birthDate, birthDatePrecision) => {
			const merged = mergeProfiles(yearless, profile({ birthDate, birthDatePrecision }));

			expect(merged).toMatchObject({ birthDate: '1981-05-05', birthDatePrecision: 'full' });
		}
	);

	it.each([
		['1981', 'age'],
		['--04-23', 'month_day'],
		[null, 'full']
	] as const)('takes no year from %s (%s)', (birthDate, birthDatePrecision) => {
		const merged = mergeProfiles(yearless, profile({ birthDate, birthDatePrecision }));

		expect(merged).toMatchObject({ birthDate: '--05-05', birthDatePrecision: 'month_day' });
	});

	it('keeps 29 February without a year where the recorded one has none', () => {
		const leapDay = profile({ birthDate: '--02-29', birthDatePrecision: 'month_day' });
		const withYear = (birthDate: string) =>
			mergeProfiles(leapDay, profile({ birthDate, birthDatePrecision: 'year' }));

		expect(withYear('1981')).toMatchObject({
			birthDate: '--02-29',
			birthDatePrecision: 'month_day'
		});
		expect(withYear('1980')).toMatchObject({
			birthDate: '1980-02-29',
			birthDatePrecision: 'full'
		});
	});

	it('carries a death across, with the day it was recorded with', () => {
		const merged = mergeProfiles(
			profile({ isDeceased: false }),
			profile({ isDeceased: true, deathDate: '2021-03-04' })
		);

		expect(merged).toMatchObject({ isDeceased: true, deathDate: '2021-03-04' });
	});

	it('does not resurrect anyone the survivor already records as gone', () => {
		const merged = mergeProfiles(
			profile({ isDeceased: true, deathDate: '2020-01-01' }),
			profile({ isDeceased: false })
		);

		expect(merged).toMatchObject({ isDeceased: true, deathDate: '2020-01-01' });
	});

	it('wears the other face only when the survivor has none', () => {
		expect(
			mergeProfiles(profile({ avatarPhotoId: 'p-keep' }), profile({ avatarPhotoId: 'p-other' }))
				.avatarPhotoId
		).toBe('p-keep');
		expect(mergeProfiles(profile({}), profile({ avatarPhotoId: 'p-other' })).avatarPhotoId).toBe(
			'p-other'
		);
	});

	it('keeps *no last name* when neither brings a last name, from either record', () => {
		expect(mergeProfiles(profile({}), profile({ withoutLastNameAt: 5 })).withoutLastNameAt).toBe(5);
		expect(mergeProfiles(profile({ withoutLastNameAt: 7 }), profile({})).withoutLastNameAt).toBe(7);
		// The control: nobody settled either of them, so the merged person stays unmarked.
		expect(mergeProfiles(profile({}), profile({})).withoutLastNameAt).toBeNull();
	});

	it('ends *no last name* when either record brings a last name', () => {
		expect(
			mergeProfiles(profile({ withoutLastNameAt: 7 }), profile({ lastName: 'Brunner' }))
		).toMatchObject({ lastName: 'Brunner', withoutLastNameAt: null });
		expect(
			mergeProfiles(profile({ lastName: 'Brunner' }), profile({ withoutLastNameAt: 5 }))
		).toMatchObject({ lastName: 'Brunner', withoutLastNameAt: null });
	});

	it('changes nothing when the record merged away says nothing at all', () => {
		const keep = profile({ firstName: 'Hans', description: 'Nachbar', birthDate: '1955-11-02' });

		expect(mergeProfiles(keep, empty)).toEqual(keep);
	});
});
