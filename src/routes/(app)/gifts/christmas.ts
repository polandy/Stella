import { christmasCounts, christmasPeople, type ListState } from '#lib/gifts/christmas-list.js';
import { christmasFrom } from '#lib/gifts/idea-list.js';
import type { OverviewGift, OverviewOccasion } from '#lib/gifts/occasion-overview.js';
import { addDays } from '#lib/dates/month.js';
import type { Locale } from '#lib/i18n/locales.js';
import type { Viewer } from '#lib/server/access/visibility.js';
import { listGiftsGivenForOccasion } from '#lib/server/domain/gifts/gifts.js';
import { listOccasionEntries } from '#lib/server/domain/gifts/occasion-list.js';
import type { AppServices } from '#lib/server/services/app-services.js';

// The Christmas card of `By occasion` (docs/dev/02 §2.25.18): everybody the household gives to, those with nothing first.

/** One person on the list, as the card draws them. */
export interface ChristmasRow {
	contactId: string;
	name: string;
	firstName: string;
	avatarPhotoId: string | null;
	state: ListState;
	gifts: OverviewGift[];
	lastYear: string | null;
}

const STATE_ORDER: Record<ListState, number> = { nothing: 0, toBuy: 1, ready: 2 };

export async function christmasOf(
	services: AppServices,
	viewer: Viewer,
	locale: Locale,
	today: string,
	occasions: readonly OverviewOccasion[]
) {
	const { date: eve, daysUntil } = christmasFrom(today);
	const own = occasions.find((occasion) => occasion.on === eve);
	const gifts = (own?.recipients ?? []).flatMap((recipient) => recipient.gifts);
	// A gift given on or after this day still counts as last year's.
	const since = addDays(eve, -400);
	const [entries, given] = await Promise.all([
		listOccasionEntries(services.gifts.occasionListDeps, viewer, 'christmas'),
		listGiftsGivenForOccasion(services.gifts.giftDeps, viewer, { occasion: 'christmas', since })
	]);
	const lastGiven = given.flatMap((gift) =>
		gift.givenOn === null ? [] : [{ contactId: gift.contactId, givenOn: gift.givenOn }]
	);
	const listed = christmasPeople({
		eve,
		entries,
		planned: gifts.flatMap((gift) =>
			gift.state === 'idea' || gift.state === 'bought'
				? [{ contactId: gift.contactId, state: gift.state }]
				: []
		),
		lastGiven
	});
	const rows: ChristmasRow[] = [];
	for (const person of listed) {
		const contact = await services.gifts.giftDeps.contacts.findByIdVisibleTo(
			viewer,
			person.contactId
		);
		if (!contact || contact.archivedAt !== null) continue;
		const newest = given
			.filter((gift) => gift.contactId === person.contactId)
			.sort((a, b) => (b.givenOn ?? '').localeCompare(a.givenOn ?? ''))[0];
		rows.push({
			contactId: person.contactId,
			name: contact.displayName,
			firstName: contact.firstName?.trim() || contact.displayName,
			avatarPhotoId: contact.avatarPhotoId,
			state: person.state,
			gifts: gifts.filter((gift) => gift.contactId === person.contactId),
			lastYear: newest?.title ?? null
		});
	}
	rows.sort(
		(a, b) =>
			STATE_ORDER[a.state] - STATE_ORDER[b.state] || a.firstName.localeCompare(b.firstName, locale)
	);
	return {
		eve,
		daysUntil,
		people: rows,
		counts: christmasCounts(rows)
	};
}
