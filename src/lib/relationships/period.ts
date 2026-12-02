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
