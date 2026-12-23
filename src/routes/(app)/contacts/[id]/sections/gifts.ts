import { todayFor } from '#lib/dates/today.js';
import { householdGivers, livingAmong } from '#lib/gifts/giver-suggestions.js';
import { systemClock } from '#lib/server/clock.js';
import { giftBirthdayOf } from '../../../_shared/gift-occasions';
import { giftView, givenGiftView } from '../person-view';
import { giftGroupView } from '../gift-group-view';
import type { SectionInput } from './input';

/** Ideas, given and received gifts (docs/dev/02 §2.25), already visibility-scoped. */
export function giftsSection({ read, ctx, contact }: SectionInput) {
	return {
		gifts: read.gifts.map((gift) => giftView(gift, ctx)),
		gives: read.givenBy.map((gift) => givenGiftView(gift, contact.id)),
		keepFrom: read.keepFrom,
		giftGroups: read.giftGroups.map((found) => giftGroupView(found, ctx)),
		giftPlaces: read.giftPlaces,
		giftBirthday: giftBirthdayOf(read.dateSources, contact.id, todayFor(systemClock)),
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
