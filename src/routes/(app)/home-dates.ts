// Apart from `home-view.ts`, which the browser imports too.

import {
	UPCOMING_LIMIT,
	upcomingDates,
	type UpcomingSource
} from '#lib/server/domain/dates/upcoming.js';

/** *This week* ranks every date ahead; *Coming up* lists only the first few (docs/dev/design/screens/home.md). */
export function datesForHome(sources: UpcomingSource[], today: string) {
	const every = upcomingDates(sources, today, { limit: Number.POSITIVE_INFINITY });
	return { every, comingUp: every.slice(0, UPCOMING_LIMIT) };
}
