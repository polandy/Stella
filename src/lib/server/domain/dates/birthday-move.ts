import { DATE_SHAPE, isRealCalendarDay, isWholeDay } from '../../../dates/calendar';
import { dates as en } from '../../../i18n/messages/en/dates';
import { dates as de } from '../../../i18n/messages/de/dates';

// Pure: the one rule that moves a person's birthday rows into the profile, for the migration and the archive import alike (docs/dev/02 §2.13.2, ADR-152).

/** The profile's birthday columns. */
export interface ProfileBirthday {
	birthDate: string | null;
	birthDatePrecision: 'full' | 'month_day' | 'year';
	birthYearEstimate: string | null;
	birthdayMuted: boolean;
}

/** An `important_date` row of kind `birthday`, as it was stored. */
export interface BirthdayRow {
	id: string;
	date: string;
	label: string | null;
	recursYearly: boolean;
	remind: boolean;
	updatedAt: number;
}

/** A value kept beside the birthday: an ordinary custom date that does not remind. */
export interface OtherBirthday {
	id: string;
	label: string;
	date: string;
	recursYearly: boolean;
}

export interface MovedBirthday {
	profile: ProfileBirthday;
	others: OtherBirthday[];
}

/** The kept value's name in the reader's language, with the year when only a year is kept. */
export type OtherBirthdayName = (year: string | null) => string;

/** The name a kept value gets in `locale`, English when the locale is unknown; the catalogues are read directly, as a start may not have loaded German yet. */
export function otherBirthdayName(locale: string | null): OtherBirthdayName {
	const words = locale === 'de' ? de : en;
	return (year) =>
		year ? words['dates.otherBirthdayYear']({ year }) : words['dates.otherBirthday'];
}

/** Suffix of the id the profile's own value gets when it is kept (re-reading an archive doubles nothing). */
export const PROFILE_VALUE_ID_SUFFIX = '-profile';

interface Day {
	year: string | null;
	/** `--MM-DD`. */
	monthDay: string;
}

/** A full day or a `--MM-DD` that exists; null for anything else. */
function readDay(date: string): Day | null {
	const match = DATE_SHAPE.exec(date);
	if (!match || !isRealCalendarDay(date)) return null;
	return match[1]
		? { year: match[1], monthDay: `--${match[2]}-${match[3]}` }
		: { year: null, monthDay: date };
}

function profileDay(profile: ProfileBirthday): Day | null {
	const { birthDate, birthDatePrecision } = profile;
	if (birthDate === null || birthDatePrecision === 'year') return null;
	return readDay(birthDate);
}

function profileYear(profile: ProfileBirthday): string | null {
	const { birthDate, birthDatePrecision } = profile;
	if (birthDate === null || birthDatePrecision === 'month_day') return null;
	return /^\d{4}/.exec(birthDate)?.[0] ?? null;
}

type Birth = Pick<ProfileBirthday, 'birthDate' | 'birthDatePrecision' | 'birthYearEstimate'>;

/** A day without a year joined with a year; where that year has no such day, the year stays an estimate. */
function joined(monthDay: string, year: string): Birth {
	const whole = `${year}${monthDay.slice(1)}`;
	return isWholeDay(whole)
		? { birthDate: whole, birthDatePrecision: 'full', birthYearEstimate: null }
		: { birthDate: monthDay, birthDatePrecision: 'month_day', birthYearEstimate: year };
}

/** The profile's value the winning row displaces, as a date and a name; null when it says nothing else. */
interface Displaced {
	date: string;
	/** The year a kept year-only value names, or null. */
	year: string | null;
	/** What another row must hold to count as the same value. */
	value: string;
}

/** The birthday afterwards and what of the profile is kept, by the table of docs/dev/02 §2.13.2. */
function settle(profile: ProfileBirthday, win: Day): { birth: Birth; displaced: Displaced | null } {
	const own = profileDay(profile);
	const year = profileYear(profile);
	const { birthDate, birthDatePrecision } = profile;
	if (win.year !== null) {
		const birth: Birth = {
			birthDate: `${win.year}${win.monthDay.slice(1)}`,
			birthDatePrecision: 'full',
			birthYearEstimate: null
		};
		if (birthDate === null) return { birth, displaced: null };
		if (birthDatePrecision === 'full' && birthDate !== birth.birthDate) {
			return { birth, displaced: { date: birthDate, year: null, value: birthDate } };
		}
		if (birthDatePrecision === 'month_day' && own?.monthDay !== win.monthDay) {
			return { birth, displaced: { date: birthDate, year: null, value: birthDate } };
		}
		if (birthDatePrecision === 'year' && year !== win.year) {
			return { birth, displaced: { date: win.monthDay, year, value: birthDate } };
		}
		return { birth, displaced: null };
	}

	const dayOnly: Birth = {
		birthDate: win.monthDay,
		birthDatePrecision: 'month_day',
		birthYearEstimate: profile.birthYearEstimate
	};
	if (birthDate === null) return { birth: dayOnly, displaced: null };
	if (birthDatePrecision === 'month_day') {
		const displaced =
			own?.monthDay === win.monthDay ? null : { date: birthDate, year: null, value: birthDate };
		return { birth: dayOnly, displaced };
	}
	if (birthDatePrecision === 'year')
		return { birth: joined(win.monthDay, birthDate), displaced: null };
	if (own?.monthDay === win.monthDay) {
		return {
			birth: { birthDate, birthDatePrecision, birthYearEstimate: null },
			displaced: null
		};
	}
	// A full profile day elsewhere in the year: the row's day with the profile's year.
	const birth = year ? joined(win.monthDay, year) : dayOnly;
	return { birth, displaced: { date: birthDate, year: null, value: birthDate } };
}

const latestFirst = (a: BirthdayRow, b: BirthdayRow) =>
	b.updatedAt - a.updatedAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Whether `row` says nothing the birthday afterwards does not. */
function sameAs(row: Day | null, birth: Birth): boolean {
	if (row === null || birth.birthDate === null) return false;
	const date = row.year === null ? row.monthDay : `${row.year}${row.monthDay.slice(1)}`;
	if (date === birth.birthDate) return true;
	return (
		row.year === null &&
		birth.birthDatePrecision === 'full' &&
		birth.birthDate.endsWith(row.monthDay.slice(1))
	);
}

const holds = (date: string, value: string) =>
	date === value || (/^\d{4}$/.test(value) && date.startsWith(`${value}-`));

/**
 * Moves the birthday rows of one person into the profile: a row with a year counts first, then the
 * last changed one; whatever it displaces, every other row with another value, a row with its own
 * text and a one-time row stay as muted custom dates.
 */
export function moveBirthdayRows(
	profile: ProfileBirthday,
	rows: readonly BirthdayRow[],
	name: OtherBirthdayName
): MovedBirthday {
	if (rows.length === 0) return { profile, others: [] };
	const read = rows.map((row) => ({ row, day: readDay(row.date) }));
	const dated = read.filter((r) => r.day?.year != null).sort((a, b) => latestFirst(a.row, b.row));
	const undated = read
		.filter((r) => r.day !== null && r.day.year === null)
		.sort((a, b) => latestFirst(a.row, b.row));
	const winner = dated[0] ?? undated[0] ?? null;

	const kept = (row: BirthdayRow): OtherBirthday => ({
		id: row.id,
		label: row.label ?? name(null),
		date: row.date,
		recursYearly: row.recursYearly
	});

	const anyMuted = rows.some((row) => !row.remind);
	if (winner === null || winner.day === null) {
		const namesADay = profileDay(profile) !== null;
		return {
			profile: { ...profile, birthdayMuted: profile.birthdayMuted || (anyMuted && namesADay) },
			others: rows.map(kept)
		};
	}

	const { birth, displaced } = settle(profile, winner.day);
	const others: OtherBirthday[] = [];
	for (const { row, day } of read) {
		const isWinner = row === winner.row;
		const ownWords = row.label !== null || !row.recursYearly;
		if (isWinner ? ownWords : ownWords || !sameAs(day, birth)) others.push(kept(row));
	}
	if (displaced && !others.some((other) => holds(other.date, displaced.value))) {
		others.push({
			id: `${winner.row.id}${PROFILE_VALUE_ID_SUFFIX}`,
			label: name(displaced.year),
			date: displaced.date,
			recursYearly: true
		});
	}

	const muted = profile.birthdayMuted || anyMuted || !winner.row.recursYearly;
	return { profile: { ...birth, birthdayMuted: muted }, others };
}
