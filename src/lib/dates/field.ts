import { isRealCalendarDay } from './calendar';

// Built from the app's locale, as `<input type="date">` follows the browser's; a blank year gives `--MM-DD` (docs/dev/05 §5.7, docs/dev/03).

/** The three segments, as text exactly as typed — empty means "not filled in yet". */
export interface DateParts {
	day: string;
	month: string;
	year: string;
}

/** One segment of the field. */
export type DateSegment = keyof DateParts;

/** Years are stored four-digit; anything else is a typo, not a date. */
const YEAR_SHAPE = /^\d{4}$/;

/** A leap year, so a year-less 29 February validates rather than being refused. */
const CARRIER_YEAR = 2000;

/** Read out of `Intl` rather than a table, so a new language is ordered correctly. */
export function segmentOrder(intlLocale: string): DateSegment[] {
	const order = new Intl.DateTimeFormat(intlLocale)
		.formatToParts(new Date(Date.UTC(CARRIER_YEAR, 0, 1)))
		.map((part) => part.type)
		.filter((type): type is DateSegment => type === 'day' || type === 'month' || type === 'year');
	// A locale that somehow names fewer than three must not cost the field a segment.
	return order.length === 3 ? order : ['day', 'month', 'year'];
}

/** The twelve month names in this language, January first. */
export function monthNames(intlLocale: string): string[] {
	const format = new Intl.DateTimeFormat(intlLocale, { month: 'long', timeZone: 'UTC' });
	return Array.from({ length: 12 }, (_, index) =>
		format.format(new Date(Date.UTC(CARRIER_YEAR, index, 1)))
	);
}

const pad = (value: string): string => value.padStart(2, '0');

/** Empty while incomplete or impossible, which is how the field says "nothing to submit", like a blank native date input. */
export function partsToIso(parts: DateParts): string {
	const day = parts.day.trim();
	const month = parts.month.trim();
	const year = parts.year.trim();
	if (day === '' || month === '') return '';
	if (year !== '' && !YEAR_SHAPE.test(year)) return '';

	const value = year === '' ? `--${pad(month)}-${pad(day)}` : `${year}-${pad(month)}-${pad(day)}`;
	return isRealCalendarDay(value) ? value : '';
}

/** What is wrong with the segments as they stand, in the field's own terms. */
export type DateProblem = 'incomplete' | 'noSuchDay' | 'inFuture' | 'ageUnreadable';

/** What the field may be told about the date it is asking for. */
export interface DateExpectation {
	/** The year may be left blank, making the value a year-less `--MM-DD`. */
	allowYearUnknown?: boolean;
	/** The latest day allowed, as a full ISO day. */
	max?: string;
	/** The age typed in place of the year, as typed. */
	age?: string;
}

/** Null when usable, the untouched field included (that is `required`'s job); a half-filled date is refused, or an optional field would store nothing. */
export function dateProblem(parts: DateParts, expected: DateExpectation = {}): DateProblem | null {
	const day = parts.day.trim();
	const month = parts.month.trim();
	const year = parts.year.trim();
	const age = (expected.age ?? '').trim();
	// An age alone is an estimated birth year (docs/dev/02 §2.13), whole or not at all.
	if (day === '' && month === '' && year === '') {
		return age !== '' && wholeAge(age) === null ? 'ageUnreadable' : null;
	}
	if (age !== '' && year === '' && day !== '' && month !== '') {
		return 'ageUnreadable';
	}

	const yearAnswered = expected.allowYearUnknown === true || year !== '';
	if (day === '' || month === '' || !yearAnswered) return 'incomplete';

	const iso = partsToIso(parts);
	if (iso === '') return 'noSuchDay';
	// A year-less day has no year to be later than anything.
	if (expected.max !== undefined && !iso.startsWith('--') && iso > expected.max) return 'inFuture';
	return null;
}

/** What a stored value looks like in the three segments; empty parts for no value. */
export function isoToParts(value: string): DateParts {
	const yearless = value.startsWith('--');
	const match = /^(?:(\d{4})-)?-?(\d{2})-(\d{2})$/.exec(yearless ? value.slice(1) : value);
	if (!match) return { day: '', month: '', year: '' };
	return {
		day: String(Number(match[3])),
		month: String(Number(match[2])),
		year: match[1] ?? ''
	};
}

/** The oldest age the field takes: a typo beyond it would place a birthday centuries back. */
const MAX_AGE = 150;

/** The age as a whole number of years from 0 to `MAX_AGE`; null for anything else. */
export function wholeAge(age: string): number | null {
	const years = age.trim();
	return /^\d{1,3}$/.test(years) && Number(years) <= MAX_AGE ? Number(years) : null;
}

/** This year less the age, so the estimate reads the typed age back until New Year (docs/dev/03 §3.4); empty for no whole age. */
export function estimateFromAge(age: string, today: string): string {
	const years = wholeAge(age);
	return years === null ? '' : String(Number(today.slice(0, 4)) - years);
}

/** Empty while day, month or age is missing; a birthday on `today` has passed; 29 February is still to come until 1 March in a common year. */
export function birthYearFromAge(parts: DateParts, age: string, today: string): string {
	const day = Number(parts.day.trim());
	const month = Number(parts.month.trim());
	const years = wholeAge(age);
	if (!day || !month || years === null) return '';

	const [thisYear, thisMonth, thisDay] = today.split('-').map(Number);
	const stillToCome = month > thisMonth || (month === thisMonth && day > thisDay);
	return String(thisYear - years - (stillToCome ? 1 : 0));
}

/** A full ISO day with its weekday, e.g. `So., 15.11.2026`; null for a year-less day or none. */
export function weekdayDate(iso: string, intlLocale: string): string | null {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
	if (!match) return null;
	return new Intl.DateTimeFormat(intlLocale, {
		weekday: 'short',
		day: '2-digit',
		month: '2-digit',
		year: 'numeric',
		timeZone: 'UTC'
	}).format(new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))));
}
