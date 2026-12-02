import type { DateLanguage } from '#lib/dates/labels.js';

// Months, not days: *Aug 2025 – Jul 2026* (docs/dev/02 §2.4.2).

/** One end of the period: month and year, or the year alone when that is all that is stored. */
function monthOrYear(lang: DateLanguage, value: string): string {
	const [year, month] = value.split('-');
	if (!month) return year;
	return new Date(`${year}-${month}-01T00:00:00Z`).toLocaleDateString(lang.intlLocale, {
		month: 'short',
		year: 'numeric',
		timeZone: 'UTC'
	});
}

/** *23/24*, a single year once, an open end as *from Aug 2025*; null when the circle has none. */
export function circleShortPeriodLabel(
	lang: DateLanguage,
	startDate: string | null,
	endDate: string | null
): string | null {
	if (startDate && endDate) {
		const [from, to] = [startDate.slice(0, 4), endDate.slice(0, 4)];
		return from === to ? from : `${from.slice(2)}/${to.slice(2)}`;
	}
	return circlePeriodLabel(lang, startDate, endDate);
}

/** The period in the reader's language, or null when the circle has none. */
export function circlePeriodLabel(
	lang: DateLanguage,
	startDate: string | null,
	endDate: string | null
): string | null {
	const start = startDate ? monthOrYear(lang, startDate) : null;
	const end = endDate ? monthOrYear(lang, endDate) : null;
	if (start && end) return lang.t('circles.period.range', { start, end });
	if (start) return lang.t('circles.period.from', { start });
	if (end) return lang.t('circles.period.until', { end });
	return null;
}
