import { hasGiftDay } from '../../../gifts/gifts';
import { giverViewOf } from '../../../gifts/giver';
import { handsOver } from '../../../gifts/occasions';
import { phrase } from '../../../i18n/phrase';
import type { Viewer } from '../../access/visibility';
import {
	hiddenOf,
	InvalidGiftError,
	requireVisibleGift,
	type GiftActor,
	type GiftDeps
} from './gifts';

// Still the idea's row, state *bought*; its when stays, so *Not bought yet* finds it as it was (docs/dev/02 §2.25.9).

export interface MarkGiftBoughtInput {
	contactId: string;
	giftId: string;
	/** True: bought. False: not bought yet after all, an idea again. */
	bought: boolean;
	/** Where it is kept (D20); absent or blank keeps the place a bought gift has. */
	storedAt?: string | null;
	/** What it cost (§2.25.16); absent keeps the value the gift has, null clears it. */
	value?: number | null;
	/** Kept from the member it is for (D23); only its author decides, absent keeps it as it was. */
	hiddenFromRecipient?: boolean;
}

/** An idea bought, maybe kept somewhere, or an idea again with its place forgotten; a no-op is a no-op. */
export async function markGiftBought(
	deps: Pick<GiftDeps, 'gifts' | 'clock' | 'ownPeople'>,
	actor: GiftActor,
	input: MarkGiftBoughtInput
): Promise<{ giftId: string }> {
	const gift = await requireVisibleGift(deps, actor, input.contactId, input.giftId);
	if (hasGiftDay(gift.state)) throw new InvalidGiftError(phrase('errors.gift.alreadyGiven'));
	// It is still in the house: *Back to the stock* removes the gift and frees its piece (§2.25.17).
	if (!input.bought && gift.stockItemId !== null)
		throw new InvalidGiftError(phrase('errors.stock.backInstead'));
	const to = input.bought ? 'bought' : 'idea';
	const storedAt = input.bought ? input.storedAt?.trim() || gift.storedAt : null;
	const value = input.value === undefined ? gift.value : input.value;
	const asksHidden =
		gift.createdBy === actor.userId
			? (input.hiddenFromRecipient ?? gift.hiddenFromRecipient)
			: gift.hiddenFromRecipient;
	if (
		gift.state === to &&
		storedAt === gift.storedAt &&
		value === gift.value &&
		asksHidden === gift.hiddenFromRecipient
	) {
		return { giftId: gift.id };
	}
	const hidden =
		asksHidden === gift.hiddenFromRecipient
			? gift.hiddenFromRecipient
			: await hiddenOf(deps, actor, gift.contactId, gift.visibility, asksHidden);
	await deps.gifts.update(actor.householdId, {
		...gift,
		state: to,
		storedAt,
		value,
		hiddenFromRecipient: hidden,
		updatedAt: deps.clock.now()
	});
	return { giftId: gift.id };
}

/** Where the viewer's household has kept bought gifts so far, for *Bought…* to offer (D20). */
export const giftPlaces = (deps: Pick<GiftDeps, 'gifts'>, viewer: Viewer): Promise<string[]> =>
	deps.gifts.listStoredPlacesVisibleTo(viewer);

/** The bought gifts the viewer may see per person, by title, a person with none left out; only those the household hands over itself (D17), never someone else's. */
export async function readyGifts(
	deps: Pick<GiftDeps, 'gifts' | 'ownPeople' | 'kinship' | 'contacts'>,
	viewer: Viewer,
	contactIds: readonly string[]
): Promise<Map<string, string[]>> {
	const ready = new Map<string, string[]>();
	if (contactIds.length === 0) return ready;
	const boughtGifts = await deps.gifts.listBoughtVisibleTo(viewer, [...new Set(contactIds)]);
	if (boughtGifts.length === 0) return ready;
	const ours = await householdGiverIds(deps, viewer);
	for (const gift of boughtGifts) {
		if (!handsOver(giverViewOf(gift), ours)) continue;
		ready.set(gift.contactId, [...(ready.get(gift.contactId) ?? []), gift.title]);
	}
	return ready;
}

/** The living members' own people and their living children the viewer sees: the household's givers, as the Gifts card counts them. */
async function householdGiverIds(
	deps: Pick<GiftDeps, 'ownPeople' | 'kinship' | 'contacts'>,
	viewer: Viewer
): Promise<Set<string>> {
	const owners = await deps.ownPeople.membersOwnPeople(viewer.householdId);
	const { parentEdges } = await deps.kinship.loadKinshipGraphVisibleTo(viewer);
	const alive = async (id: string) => {
		const person = await deps.contacts.findByIdVisibleTo(viewer, id);
		return person !== null && !person.isDeceased;
	};
	const members = new Set<string>();
	for (const { contactId } of owners) if (await alive(contactId)) members.add(contactId);
	const ours = new Set(members);
	for (const edge of parentEdges) {
		if (members.has(edge.parentId) && (await alive(edge.childId))) ours.add(edge.childId);
	}
	return ours;
}
