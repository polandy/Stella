import { dayHeading, type DateLanguage } from '#lib/dates/labels.js';

// Under *Today* and *Yesterday* a row shows its time, under older dates nothing; days use the server's `timeZone` so server and browser agree on *Today*.

/** One day of the stream: its heading and its items, in the order they came. */
export interface StreamDay<T> {
	label: string;
	items: T[];
}

/** The time an item shows under its day. */
export interface StreamTime {
	/** The time of day under *Today* and *Yesterday*; empty under an older day. */
	label: string;
	/** The full date and time, for the tooltip. */
	title: string;
	/** The instant, for `<time datetime>`. */
	datetime: string;
}

/** Groups a newest-first stream by the calendar day in `timeZone` each item was written on. */
export function streamDays<T extends { at: number }>(
	lang: DateLanguage,
	items: readonly T[],
	now: number,
	timeZone: string
): StreamDay<T>[] {
	const days: StreamDay<T>[] = [];
	for (const item of items) {
		const label = dayHeading(lang, dayIn(item.at, timeZone), dayIn(now, timeZone));
		const last = days.at(-1);
		if (last && last.label === label) last.items.push(item);
		else days.push({ label, items: [item] });
	}
	return days;
}

/** What an item shows beside it, given the day heading it sits under. */
export function streamTime(
	lang: DateLanguage,
	at: number,
	now: number,
	timeZone: string
): StreamTime {
	const instant = new Date(at);
	return {
		label:
			daysBefore(at, now, timeZone) <= YESTERDAY
				? instant.toLocaleTimeString(lang.intlLocale, {
						hour: '2-digit',
						minute: '2-digit',
						timeZone
					})
				: '',
		title: instant.toLocaleString(lang.intlLocale, {
			weekday: 'long',
			day: 'numeric',
			month: 'long',
			year: 'numeric',
			hour: '2-digit',
			minute: '2-digit',
			timeZone
		}),
		datetime: instant.toISOString()
	};
}

/** *for Mon, 30 Nov* when a moment's entry day is not the day it was written on, else ''. */
export function entryDayNote(
	lang: DateLanguage,
	entryDate: string,
	at: number,
	timeZone: string
): string {
	const written = dayIn(at, timeZone);
	if (entryDate === written) return '';
	const day = new Date(entryDate).toLocaleDateString(lang.intlLocale, {
		timeZone: 'UTC',
		weekday: 'short',
		day: 'numeric',
		month: 'short',
		...(entryDate.slice(0, 4) === written.slice(0, 4) ? {} : { year: 'numeric' })
	});
	return lang.t('home.entryForDay', { day });
}

const YESTERDAY = 1;
const DAY_MS = 86_400_000;

/** The calendar day `ms` falls on in `timeZone`, as `YYYY-MM-DD` (en-CA writes it so). */
function dayIn(ms: number, timeZone: string): string {
	return new Date(ms).toLocaleDateString('en-CA', { timeZone });
}

/** Whole calendar days in `timeZone` between `at` and `now`, counted as UTC days, so no DST hour. */
function daysBefore(at: number, now: number, timeZone: string): number {
	return Math.round((Date.parse(dayIn(now, timeZone)) - Date.parse(dayIn(at, timeZone))) / DAY_MS);
}
