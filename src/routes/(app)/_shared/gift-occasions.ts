import { giverViewOf } from '#lib/gifts/giver.js';
import { nextOccasionFor, type DateAhead } from '#lib/gifts/idea-list.js';
import { occasionOverview } from '#lib/gifts/occasion-overview.js';
import { upcomingDates, type UpcomingSource } from '#lib/server/domain/dates/upcoming.js';
import type { listPlanned } from '#lib/server/domain/gifts/planned.js';

// The occasion overview as `/gifts` and Home both build it (docs/dev/features/2.25-gifts.md §2.25.6).

/** Christmas Eve is never more than a year off, so no birthday further out can come first. */
const BIRTHDAY_HORIZON_DAYS = 366;

// Muting silences the reminder, not the occasion.
export const birthdaysAhead = (sources: UpcomingSource[], today: string) =>
	upcomingDates(
		sources.map((source) => (source.kind === 'birthday' ? { ...source, remind: true } : source)),
		today,
		{ horizonDays: BIRTHDAY_HORIZON_DAYS, limit: Infinity }
	);

/** The person's next birthday as `/gifts` counts it, a muted one too. */
export const giftBirthdayOf = (sources: UpcomingSource[], contactId: string, today: string) =>
	birthdaysAhead(sources, today).find(
		(date) => date.kind === 'birthday' && date.contactId === contactId
	)?.date ?? null;

export function giftOccasions(
	planned: Awaited<ReturnType<typeof listPlanned>>,
	ahead: readonly DateAhead[],
	today: string
) {
	return occasionOverview(
		planned.map((gift) => ({
			id: gift.id,
			contactId: gift.contactId,
			contactName: gift.contactName,
			avatarPhotoId: gift.avatarPhotoId,
			title: gift.title,
			state: gift.state,
			on: gift.on,
			hasWhen: gift.when !== null,
			giver: giverViewOf(gift),
			hiddenFromRecipient: gift.hiddenFromRecipient
		})),
		(contactId) => nextOccasionFor(contactId, ahead, today).date
	);
}
