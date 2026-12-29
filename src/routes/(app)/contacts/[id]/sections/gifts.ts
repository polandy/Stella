import { todayFor } from '#lib/dates/today.js';
import { householdGivers, livingAmong } from '#lib/gifts/giver-suggestions.js';
import { stockPick } from '#lib/gifts/stock-pick.js';
import { systemClock } from '#lib/server/clock.js';
import { giftBirthdayOf } from '../../../_shared/gift-occasions';
import { giftView, givenGiftView } from '../person-view';
import { giftGroupView } from '../gift-group-view';
import type { SectionInput } from './input';

/** Ideas, given and received gifts (docs/dev/02 §2.25), already visibility-scoped. */
export function giftsSection({ read, ctx, contact, user }: SectionInput) {
	const today = todayFor(systemClock);
	return {
		// *From the stock…* for this person (§2.25.17), out of what the viewer sees of stock and gifts.
		stockPick: stockPick(
			read.stock,
			{
				id: contact.id,
				recordedBirth: contact.recordedBirth,
				birthYearEstimate: contact.birthYearEstimate,
				own: user.selfContactId === contact.id,
				gone: contact.isDeceased || contact.archivedAt !== null
			},
			read.gifts.filter((gift) => gift.state === 'given'),
			today
		),
		gifts: read.gifts.map((gift) => giftView(gift, ctx)),
		gives: read.givenBy.map((gift) => givenGiftView(gift, contact.id)),
		keepFrom: read.keepFrom,
		giftGroups: read.giftGroups.map((found) => giftGroupView(found, ctx)),
		giftPlaces: read.giftPlaces,
		giftBirthday: giftBirthdayOf(read.dateSources, contact.id, today),
		recipientIsMember: read.recipientIsMember,
		// The household's givers in the visible graph, for *Wer schenkt?* (§2.25.12).
		householdGivers: householdGivers(read.memberPeople, read.family.graph),
		// The person's links who may give: the living ones (§2.25.12).
		giverTieIds: livingAmong(
			read.family.ties.map((tie) => tie.otherContactId),
			read.family.graph
		)
	};
}
