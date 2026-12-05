import { dayParts, type DayParts } from '../../../dates/calendar';
import type { ImportantDateKind } from '../../../dates/kinds';

// Pure date arithmetic: no reminder object, a date is on the household's radar (`remind`) or not; an explicit `birthday` row overrides the derived one, which is also how a birthday is muted (docs/dev/02 §2.13).

/** How far ahead Home looks. */
export const UPCOMING_HORIZON_DAYS = 30;

/** Most upcoming dates Home shows at once. */
export const UPCOMING_LIMIT = 5;

export interface UpcomingSource {
	/** The `important_date` row's id; null for a derived birthday, which has no row. */
	dateId: string | null;
	contactId: string;
	contactName: string;
	avatarPhotoId: string | null;
	isDeceased: boolean;
	kind: ImportantDateKind;
	/** Free label for `custom` dates; null otherwise. */
	label: string | null;
	/** ISO `YYYY-MM-DD`, or `--MM-DD` when the year is unknown. */
	date: string;
	recursYearly: boolean;
	/** Whether the household wants to be reminded of it. */
	remind: boolean;
	/** True for a birthday read off `contact.birth_date` rather than an `important_date` row. */
	derived: boolean;
}

export interface UpcomingDate {
	/** The `important_date` row behind it; null for a derived birthday, which muting turns into a row. */
	dateId: string | null;
	contactId: string;
	contactName: string;
	avatarPhotoId: string | null;
	kind: ImportantDateKind;
	label: string | null;
	/** ISO date of the next occurrence. */
	date: string;
	/** Whole days from today; 0 means today. */
	daysUntil: number;
	/** Age or count reached at that occurrence, or null when the original year is unknown. */
	turning: number | null;
}

export interface UpcomingOptions {
	horizonDays?: number;
	limit?: number;
}

const DAY_MS = 86_400_000;
const utc = (year: number, month: number, day: number) => Date.UTC(year, month - 1, day);

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The next occurrence of a recurring month/day on or after `from`; 29 February falls on 1 March in a common year, so it is never silently skipped. */
function nextRecurrence(source: DayParts, from: DayParts): { ms: number; year: number } {
	for (let year = from.year!; ; year++) {
		const ms = utc(year, source.month, source.day);
		// `Date.UTC` rolls 29 February into 1 March in a common year, which is what we want.
		if (ms >= utc(from.year!, from.month, from.day)) return { ms, year };
	}
}

/** The dates on the radar, whenever they fall: deceased people and muted dates left out, a derived birthday dropped for an explicit one; *Coming up* and the calendar feed both start here (docs/dev/02 §2.13.4). */
export function datesOnTheRadar(sources: readonly UpcomingSource[]): UpcomingSource[] {
	const explicitBirthdays = new Set(
		sources.filter((s) => s.kind === 'birthday' && !s.derived).map((s) => s.contactId)
	);
	return sources.filter(
		(source) =>
			!source.isDeceased &&
			source.remind &&
			!(source.derived && source.kind === 'birthday' && explicitBirthdays.has(source.contactId))
	);
}

/** The upcoming dates for a viewer, nearest first: the dates on the radar, less one-off dates that have passed and anything beyond the horizon. */
export function upcomingDates(
	sources: UpcomingSource[],
	today: string,
	options: UpcomingOptions = {}
): UpcomingDate[] {
	const horizonDays = options.horizonDays ?? UPCOMING_HORIZON_DAYS;
	const limit = options.limit ?? UPCOMING_LIMIT;
	const from = dayParts(today);
	if (!from || from.year === null) throw new Error(`Not a calendar day: ${today}`);
	const todayMs = utc(from.year, from.month, from.day);

	const upcoming: UpcomingDate[] = [];
	for (const source of datesOnTheRadar(sources)) {
		const day = dayParts(source.date);
		if (!day) continue;

		let ms: number;
		let occurrenceYear: number;
		if (source.recursYearly) {
			({ ms, year: occurrenceYear } = nextRecurrence(day, from));
		} else {
			// A one-off date needs a real year and only counts while it is still ahead.
			if (day.year === null) continue;
			ms = utc(day.year, day.month, day.day);
			occurrenceYear = day.year;
			if (ms < todayMs) continue;
		}

		const daysUntil = Math.round((ms - todayMs) / DAY_MS);
		if (daysUntil > horizonDays) continue;

		const turning =
			day.year !== null && occurrenceYear > day.year ? occurrenceYear - day.year : null;
		upcoming.push({
			dateId: source.dateId,
			contactId: source.contactId,
			contactName: source.contactName,
			avatarPhotoId: source.avatarPhotoId,
			kind: source.kind,
			label: source.label,
			date: iso(ms),
			daysUntil,
			turning
		});
	}

	return upcoming
		.sort(
			(a, b) =>
				a.daysUntil - b.daysUntil ||
				a.contactName.localeCompare(b.contactName) ||
				a.kind.localeCompare(b.kind)
		)
		.slice(0, limit);
}
