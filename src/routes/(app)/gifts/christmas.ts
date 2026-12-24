import {
	christmasCounts,
	christmasGiven,
	christmasPeople,
	LAST_GIVEN_DAYS,
	sortChristmasRows,
	type ListState
} from '#lib/gifts/christmas-list.js';
import { handsOver } from '#lib/gifts/occasions.js';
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
	gifts: (OverviewGift & { ours: boolean })[];
	/** Bought gifts and gifts already given for this Christmas. */
	readyTitles: string[];
	lastYear: string | null;
	/** Put on the list by hand: its undo is putting on again, not clearing. */
	byHand: boolean;
}

export async function christmasOf(
	services: AppServices,
	viewer: Viewer,
	locale: Locale,
	today: string,
	occasions: readonly OverviewOccasion[],
	householdGivers: ReadonlySet<string>
) {
	const { date: eve, daysUntil } = christmasFrom(today);
	const own = occasions.find((occasion) => occasion.on === eve);
	const gifts = (own?.recipients ?? []).flatMap((recipient) => recipient.gifts);
	const since = addDays(eve, -LAST_GIVEN_DAYS);
	const [entries, given] = await Promise.all([
		listOccasionEntries(services.gifts.occasionListDeps, viewer, 'christmas'),
		listGiftsGivenForOccasion(services.gifts.giftDeps, viewer, { occasion: 'christmas', since })
	]);
	const lastGiven = given.flatMap((gift) =>
		gift.givenOn === null
			? []
			: [{ contactId: gift.contactId, givenOn: gift.givenOn, title: gift.title }]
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
		const personGiven = christmasGiven(
			eve,
			lastGiven.filter((gift) => gift.contactId === person.contactId)
		);
		const personGifts = gifts.filter((gift) => gift.contactId === person.contactId);
		rows.push({
			contactId: person.contactId,
			name: contact.displayName,
			firstName: contact.firstName?.trim() || contact.displayName,
			avatarPhotoId: contact.avatarPhotoId,
			state: person.state,
			gifts: personGifts.map((gift) => ({ ...gift, ours: handsOver(gift.giver, householdGivers) })),
			readyTitles: [
				...personGifts.filter((gift) => gift.state === 'bought').map((gift) => gift.title),
				...personGiven.thisYear
			],
			lastYear: personGiven.lastYear,
			byHand: entries.some((entry) => entry.onList && entry.contactId === person.contactId)
		});
	}
	return {
		eve,
		daysUntil,
		people: sortChristmasRows(rows, locale),
		/** Who stands off the list: putting them on again is undone by taking them off. */
		offIds: entries.filter((entry) => !entry.onList).map((entry) => entry.contactId),
		counts: christmasCounts(rows)
	};
}
