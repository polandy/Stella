import { todayFor } from '../../../dates/today';
import { holdersOf, stockWhen, type StockOccasion } from '../../../gifts/stock-assign';
import { phrase } from '../../../i18n/phrase';
import { birthOf } from '../../../when/resolve';
import { ContactGoneError } from '../contacts/require-visible';
import { viewerOf } from '../shared/idea-on-person';
import {
	giverOf,
	InvalidGiftError,
	whenOf,
	type Gift,
	type GiftActor,
	type GiftDeps,
	type GiverChoice
} from './gifts';
import { entryOf, requireVisibleStockItem, type StockDeps } from './stock';

// *Assign…* on a stock item (docs/dev/02 §2.25.17): each person picked gets an ordinary bought gift of their own (§2.25.9) that names the item; free stays derived.

export interface AssignFromStockInput {
	stockItemId: string;
	/** Whom the pieces are for, one each; a name twice counts once. */
	contactIds: string[];
	/** Each person's own next birthday, the coming Christmas Eve, or now. */
	occasion: StockOccasion;
	/** Who gives them; absent or null for *us* (§2.25.12). */
	giver?: GiverChoice | null | undefined;
	coGivers?: GiverChoice[] | undefined;
}

export type StockAssignDeps = Pick<StockDeps, 'stock' | 'ids' | 'clock'> &
	Pick<GiftDeps, 'gifts' | 'contacts' | 'ownPeople' | 'kinship'>;

/** Hand pieces of an item the member can see to people they can see; all are checked before any is stored. */
export async function assignFromStock(
	deps: StockAssignDeps,
	actor: GiftActor,
	input: AssignFromStockInput
): Promise<{ giftIds: string[] }> {
	const viewer = viewerOf(actor);
	const read = await requireVisibleStockItem(deps, actor, input.stockItemId);
	const { item } = read;
	const people = [...new Set(input.contactIds)];
	if (people.length === 0) throw new InvalidGiftError(phrase('errors.stock.noOneChosen'));
	const { free } = entryOf(read);
	if (free === 0) throw new InvalidGiftError(phrase('errors.stock.noneFree'));
	if (people.length > free)
		throw new InvalidGiftError(phrase('errors.stock.notEnoughFree', { count: free }));
	const holders = new Set(holdersOf(await deps.stock.piecesVisibleTo(viewer, [item.id])));
	const today = todayFor(deps.clock);
	const now = deps.clock.now();

	const gifts: Gift[] = [];
	for (const contactId of people) {
		const person = await deps.contacts.findByIdVisibleTo(viewer, contactId);
		if (!person) throw new ContactGoneError();
		const name = person.displayName;
		if (holders.has(contactId))
			throw new InvalidGiftError(phrase('errors.stock.alreadyHasOne', { name }));
		const birth = birthOf(person);
		const occasion = stockWhen(input.occasion, birth, today);
		if (occasion === null) throw new InvalidGiftError(phrase('errors.stock.noBirthday', { name }));
		// A present waiting in the cupboard is a surprise for a member (D23), unless they assign it themselves.
		const member = await deps.ownPeople.memberWhoseOwnPerson(actor.householdId, contactId);
		gifts.push({
			id: deps.ids.next(),
			contactId,
			createdBy: actor.userId,
			visibility: item.visibility,
			hiddenFromRecipient:
				item.visibility === 'shared' && member !== null && member !== actor.userId,
			state: 'bought',
			title: item.title,
			note: item.note,
			url: item.url,
			givenOn: null,
			occasion: null,
			when: whenOf(occasion.when, birth, today),
			whenCheckedOn: null,
			groupId: null,
			storedAt: item.storedAt,
			value: item.value,
			stockItemId: item.id,
			...(await giverOf(deps, actor, { contactId, state: 'bought' }, input.giver, input.coGivers)),
			createdAt: now,
			updatedAt: now
		});
	}
	for (const gift of gifts) await deps.gifts.insert(gift);
	return { giftIds: gifts.map((gift) => gift.id) };
}
