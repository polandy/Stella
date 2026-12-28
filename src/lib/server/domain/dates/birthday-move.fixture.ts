import type { BirthdayRow, ProfileBirthday } from './birthday-move';

// One person per line of the move table and per side rule, shared by the migration and the archive import tests, which must agree.

export interface MoveCase {
	id: string;
	profile: Omit<ProfileBirthday, 'birthdayMuted'>;
	rows: BirthdayRow[];
}

const p = (
	birthDate: string | null,
	birthDatePrecision: ProfileBirthday['birthDatePrecision'] = 'full',
	birthYearEstimate: string | null = null
) => ({ birthDate, birthDatePrecision, birthYearEstimate });

const r = (id: string, date: string, more: Partial<BirthdayRow> = {}): BirthdayRow => ({
	id,
	date,
	label: null,
	recursYearly: true,
	remind: true,
	updatedAt: 100,
	...more
});

export const MOVE_CASES: MoveCase[] = [
	{ id: 'p-none', profile: p('1984-03-12'), rows: [] },
	{ id: 'p-year-empty', profile: p(null), rows: [r('d01', '1984-03-12')] },
	{ id: 'p-year-equal', profile: p('1984-03-12'), rows: [r('d02', '1984-03-12')] },
	{ id: 'p-year-sameday', profile: p('--03-12', 'month_day'), rows: [r('d03', '1984-03-12')] },
	{ id: 'p-year-sameyear', profile: p('1984', 'year'), rows: [r('d04', '1984-03-12')] },
	{ id: 'p-year-otherday', profile: p('1985-07-01'), rows: [r('d05', '1984-03-12')] },
	{ id: 'p-year-otheryear', profile: p('1980', 'year'), rows: [r('d06', '1984-03-12')] },
	{ id: 'p-year-estimate', profile: p(null, 'full', '1983'), rows: [r('d07', '1984-03-12')] },
	{ id: 'p-day-empty', profile: p(null), rows: [r('d08', '--03-12')] },
	{ id: 'p-day-sameday', profile: p('--03-12', 'month_day'), rows: [r('d09', '--03-12')] },
	{ id: 'p-day-otherday', profile: p('--07-01', 'month_day'), rows: [r('d10', '--03-12')] },
	{ id: 'p-day-fullsame', profile: p('1984-03-12'), rows: [r('d11', '--03-12')] },
	{ id: 'p-day-fullother', profile: p('1984-07-01'), rows: [r('d12', '--03-12')] },
	{ id: 'p-day-yearonly', profile: p('1984', 'year'), rows: [r('d13', '--03-12')] },
	{ id: 'p-day-estimate', profile: p(null, 'full', '1983'), rows: [r('d14', '--03-12')] },
	{ id: 'p-leap-year', profile: p('1983', 'year'), rows: [r('d15', '--02-29')] },
	{ id: 'p-leap-full', profile: p('1983-05-03'), rows: [r('d16', '--02-29')] },
	{ id: 'p-unreadable', profile: p('1984-03-12'), rows: [r('d17', '1984-02-30')] },
	{ id: 'p-muted', profile: p(null), rows: [r('d18', '1984-03-12', { remind: false })] },
	{ id: 'p-text', profile: p(null), rows: [r('d19', '1984-03-12', { label: 'Name day too' })] },
	{ id: 'p-onetime', profile: p(null), rows: [r('d20', '1984-03-12', { recursYearly: false })] },
	{
		id: 'p-several',
		profile: p('1985-07-01'),
		rows: [
			r('d21', '--11-11', { updatedAt: 300 }),
			r('d22', '1984-03-12', { updatedAt: 200 }),
			r('d23', '1986-09-09', { updatedAt: 100 }),
			r('d24', '--03-12', { updatedAt: 50 })
		]
	}
];
