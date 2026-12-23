import type { GiftState } from './gifts';
import { isAssigned, type GiverView } from './giver';
import { occasionTally } from './occasions';

// The household's list by occasion (docs/dev/02 §2.25.6): every recipient under each day.

/** What the overview reads of a planned gift, its day already resolved for its recipient. */
export interface OverviewGift {
	id: string;
	contactId: string;
	contactName: string;
	avatarPhotoId: string | null;
	title: string;
	state: GiftState;
	/** The ISO day of its occasion; null without one. */
	on: string | null;
	/** Whether it names a time at all, with or without a day. */
	hasWhen: boolean;
	giver: GiverView;
	hiddenFromRecipient: boolean;
}

type Tally = ReturnType<typeof occasionTally>;

export interface OverviewRecipient {
	contactId: string;
	contactName: string;
	avatarPhotoId: string | null;
	tally: Tally;
	gifts: OverviewGift[];
}

export interface OverviewOccasion {
	on: string | null;
	tally: Tally;
	recipients: OverviewRecipient[];
}

/** Taken first, then free, then the ones already done. */
const rank = (gift: OverviewGift): number =>
	gift.state === 'bought' ? 2 : isAssigned(gift.giver) ? 0 : 1;

/** What *By occasion* shows: the empty state only with no open gift at all (§2.25.6). */
export function occasionPanelOf(days: number, ideaGroups: number): 'days' | 'undated' | 'empty' {
	if (days > 0) return 'days';
	return ideaGroups > 0 ? 'undated' : 'empty';
}

/** Soonest first; a gift with a time but no day comes last, and only once someone gives it or it is done. */
export function occasionOverview(
	gifts: readonly OverviewGift[],
	nextDayOf: (contactId: string) => string
): OverviewOccasion[] {
	const days = new Map<string | null, OverviewGift[]>();
	for (const gift of gifts) {
		const on = gift.hasWhen ? gift.on : nextDayOf(gift.contactId);
		if (on === null && gift.state !== 'bought' && !isAssigned(gift.giver)) continue;
		days.set(on, [...(days.get(on) ?? []), gift]);
	}
	return [...days.entries()]
		.sort(([a], [b]) => (a === b ? 0 : a === null ? 1 : b === null ? -1 : a < b ? -1 : 1))
		.map(([on, onDay]) => ({
			on,
			tally: occasionTally(onDay),
			recipients: recipientsOf(onDay)
		}));
}

function recipientsOf(gifts: readonly OverviewGift[]): OverviewRecipient[] {
	const byContact = new Map<string, OverviewGift[]>();
	for (const gift of gifts)
		byContact.set(gift.contactId, [...(byContact.get(gift.contactId) ?? []), gift]);
	return [...byContact.values()]
		.map((own) => {
			const sorted = [...own].sort((a, b) => rank(a) - rank(b));
			const { contactId, contactName, avatarPhotoId } = own[0]!;
			return { contactId, contactName, avatarPhotoId, tally: occasionTally(own), gifts: sorted };
		})
		.sort((a, b) => a.contactName.localeCompare(b.contactName));
}
