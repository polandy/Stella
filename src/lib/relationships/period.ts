import { fallsAfter } from '../dates/partial-date';
import { WIDOWED_READING, type TieStatus } from './status';

// "2015–2018" once both ends are known; a one-sided span is worded by the caller.

/** `YYYY` of an ISO day, or null when the value does not start with a year. */
const yearOf = (day: string): string | null => /^\d{4}/.exec(day)?.[0] ?? null;

/** The years a link ran, `2015–2018`, one year when both ends fall in it; null unless both are set. */
export function yearSpan(since: string | null, until: string | null): string | null {
	const from = since ? yearOf(since) : null;
	const to = until ? yearOf(until) : null;
	if (!from || !to) return null;
	return from === to ? from : `${from}–${to}`;
}

/** Years ready to show, or the one day a tie has, for the caller to word. */
export type TieSpan = { kind: 'years'; text: string } | { kind: 'since' | 'until'; day: string };

/** When a tie ran. A widowed one ends on the death, `1988–†` while its day is unknown, and shows nothing when that lies before it began. */
export function tieSpan(tie: {
	sinceDate: string | null;
	untilDate: string | null;
	reading: TieStatus;
	endDay: string | null;
}): TieSpan | null {
	const widowed = tie.reading === WIDOWED_READING;
	const since = tie.sinceDate;
	const until = widowed ? tie.endDay : tie.untilDate;
	if (widowed && fallsAfter(since, until)) return null;
	const years = yearSpan(since, until);
	if (years) return { kind: 'years', text: years };
	if (since) {
		const from = yearOf(since);
		return widowed && from ? { kind: 'years', text: `${from}–†` } : { kind: 'since', day: since };
	}
	return until ? { kind: 'until', day: until } : null;
}
