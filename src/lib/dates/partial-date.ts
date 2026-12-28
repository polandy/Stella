import { compareMonthDay, dayParts, type DayParts } from './calendar';

// A plain value, not a class, so it crosses a `load` and an import plan unchanged (docs/dev/03 §3.4).

/** How much of a date is known: a whole day, a day without a year, a year, or an estimated year. */
export type DatePrecision = 'full' | 'month_day' | 'year' | 'age';

/** `full` `YYYY-MM-DD`, `month_day` `--MM-DD`, `year` and `age` a bare `YYYY`, `age` worked out from a given age. */
export interface PartialDate {
	readonly value: string;
	readonly precision: DatePrecision;
	/** Beside a day without a year only: the estimated year an age counts from (ADR-152). */
	readonly estimatedYear?: string;
}

/** The precisions that name a day, so a birthday and its reminder can fall on them. */
export const DAY_PRECISIONS = ['full', 'month_day'] as const satisfies readonly DatePrecision[];

/** Whether a date of this precision falls on a day — a birthday can be shown and reminded. */
export function namesADay(precision: DatePrecision): boolean {
	return (DAY_PRECISIONS as readonly DatePrecision[]).includes(precision);
}

/** A typed or imported day with the precision its shape says; null when it is not a day. */
export function partialDateOfDay(value: string): PartialDate | null {
	const parts = dayParts(value);
	if (!parts) return null;
	return { value, precision: parts.year === null ? 'month_day' : 'full' };
}

const BARE_YEAR = /^\d{4}$/;

/** What a partial date says, as numbers; null when the value does not have its precision's shape. */
function known(date: PartialDate): { year: number | null; day: DayParts | null } | null {
	if (date.precision === 'year' || date.precision === 'age') {
		return BARE_YEAR.test(date.value) ? { year: Number(date.value), day: null } : null;
	}
	const parts = dayParts(date.value);
	if (!parts || (parts.year === null) !== (date.precision === 'month_day')) return null;
	return { year: parts.year, day: parts };
}

/** Grows each New Year by itself (docs/dev/03 §3.4); null for a year to come or no bare year. */
export function estimatedAge(year: string, today: string): number | null {
	const now = dayParts(today);
	if (!BARE_YEAR.test(year) || now === null || now.year === null) return null;
	const age = now.year - Number(year);
	return age >= 0 ? age : null;
}

/** Null when what is known cannot decide: a year-less day against a dated one, or the same year when either knows only the year. */
export function comparePartialDates(a: PartialDate, b: PartialDate): number | null {
	const x = known(a);
	const y = known(b);
	if (!x || !y) return null;
	if ((x.year === null) !== (y.year === null)) return null;
	if (x.year !== null && y.year !== null && x.year !== y.year) return x.year - y.year;
	if (!x.day || !y.day) return null;
	return compareMonthDay(x.day, y.day);
}

const DATED = /^\d{4}(-\d{2}(-\d{2})?)?$/;

/** Whether `day` is surely later than `other`, compared only as far as both go; an unknown or year-less date never is. */
export function fallsAfter(
	day: string | null | undefined,
	other: string | null | undefined
): boolean {
	if (!day || !other || !DATED.test(day) || !DATED.test(other)) return false;
	const length = Math.min(day.length, other.length);
	// Both are ISO prefixes of the same length, which sort as text.
	return day.slice(0, length) > other.slice(0, length);
}
