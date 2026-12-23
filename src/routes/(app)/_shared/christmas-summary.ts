import { christmasFrom } from '#lib/gifts/idea-list.js';
import { occasionSummary } from '#lib/gifts/occasion-summary.js';
import type { Viewer } from '#lib/server/access/visibility.js';
import type { UpcomingSource } from '#lib/server/domain/dates/upcoming.js';
import type { GiftDeps } from '#lib/server/domain/gifts/gifts.js';
import { listPlanned } from '#lib/server/domain/gifts/planned.js';
import { birthdaysAhead, giftOccasions } from './gift-occasions';

/** Home names Christmas from this many days before Christmas Eve. */
const NAMED_FROM_DAYS = 14;

/** Christmas Eve's gift state for *This week*, or null while it is further off. */
export async function readChristmas(
	deps: Pick<GiftDeps, 'gifts'>,
	viewer: Viewer,
	dateSources: UpcomingSource[],
	today: string
) {
	const christmas = christmasFrom(today);
	if (christmas.daysUntil > NAMED_FROM_DAYS) return null;
	const planned = await listPlanned(deps, viewer);
	const occasions = giftOccasions(planned, birthdaysAhead(dateSources, today), today);
	const recipients = occasions.find((occasion) => occasion.on === christmas.date)?.recipients;
	return { ...christmas, ...occasionSummary(recipients ?? []) };
}
