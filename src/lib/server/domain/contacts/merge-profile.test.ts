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
	birthYearEstimate: null,
	birthdayMuted: false,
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

	// Every pair of the profile states a birthday can be in (ADR-152): survivor first, then the record merged away.
	type State = 'E' | 'F' | 'D' | 'Y' | 'X' | 'Fm' | 'Dm';
	const STATES: Record<State, Partial<MergeableProfile>> = {
		E: {},
		F: { birthDate: '1984-03-12', birthDatePrecision: 'full' },
		D: { birthDate: '--03-12', birthDatePrecision: 'month_day' },
		Y: { birthDate: '1984', birthDatePrecision: 'year' },
		X: { birthYearEstimate: '1983' },
		Fm: { birthDate: '1984-03-12', birthDatePrecision: 'full', birthdayMuted: true },
		Dm: { birthDate: '--03-12', birthDatePrecision: 'month_day', birthdayMuted: true }
	};
	const birth = (
		birthDate: string | null,
		birthDatePrecision: MergeableProfile['birthDatePrecision'],
		birthYearEstimate: string | null,
		birthdayMuted: boolean
	) => ({ birthDate, birthDatePrecision, birthYearEstimate, birthdayMuted });
	const none = birth(null, 'full', null, false);
	const full = (muted = false) => birth('1984-03-12', 'full', null, muted);
	const day = (estimate: string | null = null, muted = false) =>
		birth('--03-12', 'month_day', estimate, muted);
	const year = birth('1984', 'year', null, false);
	const estimate = birth(null, 'full', '1983', false);

	it.each([
		['E', 'E', none],
		['E', 'F', full()],
		['E', 'D', day()],
		['E', 'Y', year],
		['E', 'X', estimate],
		['E', 'Fm', full(true)],
		['E', 'Dm', day(null, true)],
		['F', 'E', full()],
		['F', 'F', full()],
		['F', 'D', full()],
		['F', 'Y', full()],
		['F', 'X', full()],
		['F', 'Fm', full(true)],
		['F', 'Dm', full(true)],
		['D', 'E', day()],
		['D', 'F', full()],
		['D', 'D', day()],
		['D', 'Y', full()],
		['D', 'X', day('1983')],
		['D', 'Fm', full(true)],
		['D', 'Dm', day(null, true)],
		['Y', 'E', year],
		['Y', 'F', full()],
		['Y', 'D', full()],
		['Y', 'Y', year],
		['Y', 'X', year],
		['Y', 'Fm', full(true)],
		['Y', 'Dm', full(true)],
		['X', 'E', estimate],
		['X', 'F', full()],
		['X', 'D', day('1983')],
		['X', 'Y', year],
		['X', 'X', estimate],
		['X', 'Fm', full(true)],
		['X', 'Dm', day('1983', true)],
		['Fm', 'E', full(true)],
		['Fm', 'F', full(true)],
		['Fm', 'D', full(true)],
		['Fm', 'Y', full(true)],
		['Fm', 'X', full(true)],
		['Fm', 'Fm', full(true)],
		['Fm', 'Dm', full(true)],
		['Dm', 'E', day(null, true)],
		['Dm', 'F', full(true)],
		['Dm', 'D', day(null, true)],
		['Dm', 'Y', full(true)],
		['Dm', 'X', day('1983', true)],
		['Dm', 'Fm', full(true)],
		['Dm', 'Dm', day(null, true)]
	] as const)('survivor %s with %s merged away', (keep, away, expected) => {
		const merged = mergeProfiles(profile(STATES[keep]), profile(STATES[away]));
		const { birthDate, birthDatePrecision, birthYearEstimate, birthdayMuted } = merged;
		expect({ birthDate, birthDatePrecision, birthYearEstimate, birthdayMuted }).toEqual(expected);
	});

	it('keeps the survivor birthday when the two name different days, as before', () => {
		expect(
			mergeProfiles(
				profile({ birthDate: '1984-03-12', birthDatePrecision: 'full' }),
				profile({ birthDate: '1990-07-01', birthDatePrecision: 'full' })
			)
		).toMatchObject({ birthDate: '1984-03-12', birthDatePrecision: 'full' });
		expect(
			mergeProfiles(
				profile({ birthDate: '--03-12', birthDatePrecision: 'month_day' }),
				profile({ birthDate: '--07-01', birthDatePrecision: 'month_day' })
			)
		).toMatchObject({ birthDate: '--03-12', birthDatePrecision: 'month_day' });
	});

	it('takes the whole date merged away over a year alone, never the survivor’s year on its day', () => {
		const merged = mergeProfiles(
			profile({ birthDate: '1986', birthDatePrecision: 'year' }),
			profile({ birthDate: '1984-04-23', birthDatePrecision: 'full' })
		);
		expect(merged).toMatchObject({ birthDate: '1984-04-23', birthDatePrecision: 'full' });
	});

	it('keeps the survivor’s estimate over the one merged away', () => {
		const merged = mergeProfiles(
			profile({ birthYearEstimate: '1986' }),
			profile({ birthYearEstimate: '1984' })
		);
		expect(merged).toMatchObject({ birthDate: null, birthYearEstimate: '1986' });
	});

	it('keeps the survivor’s day without a year and joins only the other’s year to it', () => {
		const merged = mergeProfiles(
			profile({ birthDate: '--05-05', birthDatePrecision: 'month_day' }),
			profile({ birthDate: '1981-04-23', birthDatePrecision: 'full' })
		);
		expect(merged).toMatchObject({ birthDate: '1981-05-05', birthDatePrecision: 'full' });
	});

	it('keeps a year 29 February cannot join as an estimate, either way round', () => {
		const leap = profile({ birthDate: '--02-29', birthDatePrecision: 'month_day' });
		const in1983 = profile({ birthDate: '1983', birthDatePrecision: 'year' });
		const expected = {
			birthDate: '--02-29',
			birthDatePrecision: 'month_day',
			birthYearEstimate: '1983'
		};
		expect(mergeProfiles(in1983, leap)).toMatchObject(expected);
		expect(mergeProfiles(leap, in1983)).toMatchObject(expected);
		expect(
			mergeProfiles(leap, profile({ birthDate: '1980', birthDatePrecision: 'year' }))
		).toMatchObject({
			birthDate: '1980-02-29',
			birthDatePrecision: 'full',
			birthYearEstimate: null
		});
		// A leap year alone on the survivor joins the 29 February merged away.
		expect(
			mergeProfiles(profile({ birthDate: '1980', birthDatePrecision: 'year' }), leap)
		).toMatchObject({
			birthDate: '1980-02-29',
			birthDatePrecision: 'full',
			birthYearEstimate: null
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

// Every state one side can have, paired with each, different years on the two sides; each result written by hand (docs/dev/02 §2.2).
describe('mergeProfiles: the birthday cross table', () => {
	type Side =
		| 'nothing'
		| 'year'
		| 'day'
		| 'day+estimate'
		| 'estimate'
		| 'full'
		| '29 Feb'
		| '29 Feb+estimate'
		| '29 Feb leap year';
	const SURVIVOR: Record<Side, Partial<MergeableProfile>> = {
		nothing: {},
		year: { birthDate: '1986', birthDatePrecision: 'year' },
		day: { birthDate: '--05-05', birthDatePrecision: 'month_day' },
		'day+estimate': {
			birthDate: '--05-05',
			birthDatePrecision: 'month_day',
			birthYearEstimate: '1985'
		},
		estimate: { birthYearEstimate: '1985' },
		full: { birthDate: '1986-05-05', birthDatePrecision: 'full' },
		'29 Feb': { birthDate: '--02-29', birthDatePrecision: 'month_day' },
		'29 Feb+estimate': {
			birthDate: '--02-29',
			birthDatePrecision: 'month_day',
			birthYearEstimate: '1985'
		},
		'29 Feb leap year': { birthDate: '1984-02-29', birthDatePrecision: 'full' }
	};
	const MERGED_AWAY: Record<Side, Partial<MergeableProfile>> = {
		nothing: {},
		year: { birthDate: '1983', birthDatePrecision: 'year' },
		day: { birthDate: '--07-01', birthDatePrecision: 'month_day' },
		'day+estimate': {
			birthDate: '--07-01',
			birthDatePrecision: 'month_day',
			birthYearEstimate: '1981'
		},
		estimate: { birthYearEstimate: '1981' },
		full: { birthDate: '1983-07-01', birthDatePrecision: 'full' },
		'29 Feb': { birthDate: '--02-29', birthDatePrecision: 'month_day' },
		'29 Feb+estimate': {
			birthDate: '--02-29',
			birthDatePrecision: 'month_day',
			birthYearEstimate: '1981'
		},
		'29 Feb leap year': { birthDate: '1980-02-29', birthDatePrecision: 'full' }
	};
	const is = (
		birthDate: string | null,
		birthDatePrecision: MergeableProfile['birthDatePrecision'],
		birthYearEstimate: string | null = null
	) => ({ birthDate, birthDatePrecision, birthYearEstimate });
	const md = (day: string, estimate: string | null = null) => is(day, 'month_day', estimate);
	const whole = (date: string) => is(date, 'full');
	const S_FULL = whole('1986-05-05');
	const S_LEAP = whole('1984-02-29');

	it.each([
		['nothing', 'nothing', is(null, 'full')],
		['nothing', 'year', is('1983', 'year')],
		['nothing', 'day', md('--07-01')],
		['nothing', 'day+estimate', md('--07-01', '1981')],
		['nothing', 'estimate', is(null, 'full', '1981')],
		['nothing', 'full', whole('1983-07-01')],
		['nothing', '29 Feb', md('--02-29')],
		['nothing', '29 Feb+estimate', md('--02-29', '1981')],
		['nothing', '29 Feb leap year', whole('1980-02-29')],

		['year', 'nothing', is('1986', 'year')],
		['year', 'year', is('1986', 'year')],
		['year', 'day', whole('1986-07-01')],
		['year', 'day+estimate', whole('1986-07-01')],
		['year', 'estimate', is('1986', 'year')],
		['year', 'full', whole('1983-07-01')],
		['year', '29 Feb', md('--02-29', '1986')],
		['year', '29 Feb+estimate', md('--02-29', '1986')],
		['year', '29 Feb leap year', whole('1980-02-29')],

		['day', 'nothing', md('--05-05')],
		['day', 'year', whole('1983-05-05')],
		['day', 'day', md('--05-05')],
		['day', 'day+estimate', md('--05-05', '1981')],
		['day', 'estimate', md('--05-05', '1981')],
		['day', 'full', whole('1983-05-05')],
		['day', '29 Feb', md('--05-05')],
		['day', '29 Feb+estimate', md('--05-05', '1981')],
		['day', '29 Feb leap year', whole('1980-05-05')],

		['day+estimate', 'nothing', md('--05-05', '1985')],
		['day+estimate', 'year', whole('1983-05-05')],
		['day+estimate', 'day', md('--05-05', '1985')],
		['day+estimate', 'day+estimate', md('--05-05', '1985')],
		['day+estimate', 'estimate', md('--05-05', '1985')],
		['day+estimate', 'full', whole('1983-05-05')],
		['day+estimate', '29 Feb', md('--05-05', '1985')],
		['day+estimate', '29 Feb+estimate', md('--05-05', '1985')],
		['day+estimate', '29 Feb leap year', whole('1980-05-05')],

		['estimate', 'nothing', is(null, 'full', '1985')],
		['estimate', 'year', is('1983', 'year')],
		['estimate', 'day', md('--07-01', '1985')],
		['estimate', 'day+estimate', md('--07-01', '1985')],
		['estimate', 'estimate', is(null, 'full', '1985')],
		['estimate', 'full', whole('1983-07-01')],
		['estimate', '29 Feb', md('--02-29', '1985')],
		['estimate', '29 Feb+estimate', md('--02-29', '1985')],
		['estimate', '29 Feb leap year', whole('1980-02-29')],

		['full', 'nothing', S_FULL],
		['full', 'year', S_FULL],
		['full', 'day', S_FULL],
		['full', 'day+estimate', S_FULL],
		['full', 'estimate', S_FULL],
		['full', 'full', S_FULL],
		['full', '29 Feb', S_FULL],
		['full', '29 Feb+estimate', S_FULL],
		['full', '29 Feb leap year', S_FULL],

		['29 Feb', 'nothing', md('--02-29')],
		['29 Feb', 'year', md('--02-29', '1983')],
		['29 Feb', 'day', md('--02-29')],
		['29 Feb', 'day+estimate', md('--02-29', '1981')],
		['29 Feb', 'estimate', md('--02-29', '1981')],
		['29 Feb', 'full', md('--02-29', '1983')],
		['29 Feb', '29 Feb', md('--02-29')],
		['29 Feb', '29 Feb+estimate', md('--02-29', '1981')],
		['29 Feb', '29 Feb leap year', whole('1980-02-29')],

		['29 Feb+estimate', 'nothing', md('--02-29', '1985')],
		['29 Feb+estimate', 'year', md('--02-29', '1983')],
		['29 Feb+estimate', 'day', md('--02-29', '1985')],
		['29 Feb+estimate', 'day+estimate', md('--02-29', '1985')],
		['29 Feb+estimate', 'estimate', md('--02-29', '1985')],
		['29 Feb+estimate', 'full', md('--02-29', '1983')],
		['29 Feb+estimate', '29 Feb', md('--02-29', '1985')],
		['29 Feb+estimate', '29 Feb+estimate', md('--02-29', '1985')],
		['29 Feb+estimate', '29 Feb leap year', whole('1980-02-29')],

		['29 Feb leap year', 'nothing', S_LEAP],
		['29 Feb leap year', 'year', S_LEAP],
		['29 Feb leap year', 'day', S_LEAP],
		['29 Feb leap year', 'day+estimate', S_LEAP],
		['29 Feb leap year', 'estimate', S_LEAP],
		['29 Feb leap year', 'full', S_LEAP],
		['29 Feb leap year', '29 Feb', S_LEAP],
		['29 Feb leap year', '29 Feb+estimate', S_LEAP],
		['29 Feb leap year', '29 Feb leap year', S_LEAP]
	] as const)('survivor %s with %s merged away', (keep, away, expected) => {
		const merged = mergeProfiles(profile(SURVIVOR[keep]), profile(MERGED_AWAY[away]));
		const { birthDate, birthDatePrecision, birthYearEstimate } = merged;
		expect({ birthDate, birthDatePrecision, birthYearEstimate }).toEqual(expected);
	});
});
