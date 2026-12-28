import { phrase } from '../../../i18n/phrase';
import { viewerOf } from '../shared/idea-on-person';
import { isAgeKind } from '../../../when/when';
import { InvalidGiftError, requireVisibleGift, type GiftActor, type GiftDeps } from './gifts';
import { givesSurpriseAway } from './surprise-group';

// *Für jemand anderen…* (docs/dev/02 §2.25.9, D22): the present in the cupboard goes to someone else.

export interface MoveGiftInput {
	/** The person it is for now. */
	contactId: string;
	giftId: string;
	/** The person it is for from now on. */
	to: string;
}

/** A bought gift for another person: still bought, its place, givers and value kept. */
export async function moveGift(
	deps: Pick<GiftDeps, 'gifts' | 'contacts' | 'ownPeople' | 'clock'>,
	actor: GiftActor,
	input: MoveGiftInput
): Promise<{ giftId: string }> {
	const gift = await requireVisibleGift(deps, actor, input.contactId, input.giftId);
	if (gift.state !== 'bought') throw new InvalidGiftError(phrase('errors.gift.notBought'));
	if (input.to === gift.contactId) throw new InvalidGiftError(phrase('errors.gift.sameRecipient'));
	if (gift.giverContactId === input.to || gift.coGivers.some((c) => c.contactId === input.to)) {
		throw new InvalidGiftError(phrase('errors.gift.giverIsRecipient'));
	}
	if (!(await deps.contacts.findByIdVisibleTo(viewerOf(actor), input.to))) {
		throw new InvalidGiftError(phrase('errors.gift.recipientGone'));
	}
	// A present waiting in the cupboard is a surprise for a member (D23), unless the mover is that member.
	const member = await deps.ownPeople.memberWhoseOwnPerson(actor.householdId, input.to);
	const hidden = gift.visibility === 'shared' && member !== null && member !== actor.userId;
	if (
		gift.groupId !== null &&
		(await givesSurpriseAway(
			{ recipients: deps.gifts, ownPeople: deps.ownPeople },
			actor.householdId,
			gift.groupId,
			new Map([[gift.id, { contactId: input.to, hiddenFromRecipient: hidden }]])
		))
	)
		throw new InvalidGiftError(phrase('errors.giftGroup.surpriseStays'));
	await deps.gifts.update(actor.householdId, {
		...gift,
		contactId: input.to,
		// An age is the first person's; a day or a month holds for anyone.
		when: gift.when && 'age' in gift.when && isAgeKind(gift.when.kind) ? null : gift.when,
		groupId: null,
		hiddenFromRecipient: hidden,
		updatedAt: deps.clock.now()
	});
	return { giftId: gift.id };
}
