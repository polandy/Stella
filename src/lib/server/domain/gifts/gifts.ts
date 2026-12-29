import { TranslatableError } from '../../../i18n/translatable';
import { givesSurpriseAway, type GroupHolder } from './surprise-group';
import { phrase, type Phrase } from '../../../i18n/phrase';
import { FULL_DATE_SHAPE, isRealCalendarDay } from '../../../dates/calendar';
import type { StoredCoGiver } from '../../../gifts/giver';
import {
	hasGiftDay,
	type GiftOccasionPreset,
	type GiftState,
	type GiverChoice
} from '../../../gifts/gifts';
import type { PartialDate } from '../../../dates/partial-date';
import { todayFor } from '../../../dates/today';
import { ideaState, ideaWaits as waitsOn } from '../../../gifts/idea-when';
import type { WhenState } from '../../../when/state';
import { whenDay } from '../../../when/resolve';
import { sameWhen, type When } from '../../../when/when';
import type { Visibility, Viewer } from '../../access/visibility';
import type { Clock } from '../../clock';
import type { IdGenerator } from '../../id';
import type { ContactLookup } from '../contacts/contacts';
import type { KinshipGraphReads } from '../relationships/suggestion-review';
import {
	birthOfVisible,
	checkedWhen,
	keptFromPerson,
	orNull,
	requiredTitle,
	viewerOf,
	webLinkOf,
	type IdeaActor,
	type OwnPersonReads
} from '../shared/idea-on-person';

// Whoever may see a gift may change, give or remove it, a present being the household's; only its author may make it private (docs/dev/03 §3.7).

export type { GiftState };

/** What a gift says besides who gives it. */
interface GiftRecord {
	id: string;
	/** The person it is for. */
	contactId: string;
	/** Who noted it; shown as *noted by*. Who gives it is the giver below (§2.25.12). */
	createdBy: string;
	visibility: Visibility;
	/** A shared gift kept from the member whose own person it is for (§2.25.10); never a private one. */
	hiddenFromRecipient: boolean;
	state: GiftState;
	title: string;
	note: string | null;
	/** A web address only (`webLink`). */
	url: string | null;
	/** ISO `YYYY-MM-DD`; null while an idea or bought, the day for a given or received gift. */
	givenOn: string | null;
	/** A preset key (`GIFT_OCCASION_PRESETS`) or free text. */
	occasion: string | null;
	/** When an idea is meant for (docs/dev/02 §2.25.8); null for *now*, and for any given gift. */
	when: When | null;
	/** The day somebody last answered whether the idea still stands (§2.25.8); null if never. */
	whenCheckedOn: string | null;
	/** The idea it was noted with for several people (§2.25.11); null for one noted alone. */
	groupId: string | null;
	/** Where a bought gift waits to be handed over (D20); null when nobody said, or not bought. */
	storedAt: string | null;
	/** What it was worth, whole units of the instance's currency (§2.25.16); null when nobody said. */
	value: number | null;
	/** The stock item it was taken from (§2.25.17); kept when it is given or goes to someone else. */
	stockItemId: string | null;
	createdAt: number;
	updatedAt: number;
}

/** Who gives a gift as stored (§2.25.12); none of them set means *us*, as before givers. */
export interface StoredGiver {
	/** A person gives it. */
	giverContactId: string | null;
	/** *Wir*: the household itself, said outright; with people, they all sit in `coGivers`. */
	giverIsHousehold: boolean;
	/** The name of a giver whose record was deleted since; written by that delete alone. */
	giverLeftName: string | null;
	/** The givers beside the first, in the order they were named (several giving together). */
	coGivers: StoredCoGiver[];
}

/** A gift as stored and as read back. */
export interface Gift extends GiftRecord, StoredGiver {
	/** The giver's name for the reader; null for none, or a person out of their view. Read only. */
	giverName: string | null;
}

export type { GiverChoice };

/** No giver named: the household gives it, as every gift did before givers. */
export const NO_GIVER = {
	giverContactId: null,
	giverIsHousehold: false,
	giverLeftName: null,
	giverName: null,
	coGivers: []
} as const satisfies StoredGiver & Pick<Gift, 'giverName'>;

/** A given or received gift: one with a day, as the story shows it. */
export type DatedGift = Gift & { state: 'given' | 'received'; givenOn: string };

/** An open idea with the person it is for, as the household's list shows it (docs/dev/02 §2.25.6). */
export type OpenIdea = Gift & { contactName: string; avatarPhotoId: string | null };

/** A gift with whom it is for, as the giver's *Gives* tab lists it (docs/dev/02 §2.25.15). */
export type GivenGift = Gift & { contactName: string };

/** A bought gift as *Ready to give* reads it: enough to see whether the household hands it over (D17). */
export type BoughtGift = Pick<
	Gift,
	| 'id'
	| 'contactId'
	| 'title'
	| 'giverContactId'
	| 'giverIsHousehold'
	| 'giverLeftName'
	| 'giverName'
	| 'coGivers'
>;

/** A gift as a person's card lists it: with the picture of the stock item it was taken from, where the viewer may see that item. */
export type ListedGift = Gift & { stockPhotoId: string | null };

/** An open idea read with its person's birth date, so whether it still waits can be told. */
export type IdeaWithBirth<T extends Pick<Gift, 'when'>> = T & { birth: PartialDate | null };

/** Where a page of the story's gifts resumes: strictly older than this. */
export interface GiftStoryCursor {
	givenOn: string;
	createdAt: number;
}

/** Port the domain owns; the Drizzle adapter implements it with visibility-scoped reads. */
export interface GiftRepository {
	insert(gift: Gift): Promise<void>;
	/** The gift on `contactId` the viewer may see, or null. */
	findVisibleTo(viewer: Viewer, contactId: string, giftId: string): Promise<Gift | null>;
	/** Store a gift's new state and giver; the caller found it through `findVisibleTo`, and a gift on another household's person is left alone. */
	update(householdId: string, gift: Gift): Promise<void>;
	/** Remove a gift; the caller found it through `findVisibleTo`, and a gift on another household's person is left alone. */
	remove(householdId: string, giftId: string): Promise<void>;
	/** Every gift on a person the viewer may see: ideas newest first, then given and received newest day first. */
	listForContactVisibleTo(viewer: Viewer, contactId: string): Promise<ListedGift[]>;
	/** When each visible open idea on `contactIds` is meant for, with its person's birth date, for Home's *Coming up* (docs/dev/02 §2.13.3). */
	listOpenIdeaWhensVisibleTo(
		viewer: Viewer,
		contactIds: readonly string[]
	): Promise<IdeaWithBirth<Pick<Gift, 'contactId' | 'when' | 'whenCheckedOn' | 'createdAt'>>[]>;
	/** Every visible open idea, newest noted first; an archived person's ideas stay on their page only (docs/dev/02 §2.25.6). */
	listOpenIdeasVisibleTo(viewer: Viewer): Promise<IdeaWithBirth<OpenIdea>[]>;
	/** What `giverId` gives, newest noted first, through each gift's own visibility, so a surprise never shows by its giver (docs/dev/02 §2.25.15). */
	listGivenByVisibleTo(viewer: Viewer, giverId: string): Promise<GivenGift[]>;
	/** Gifts given for `occasion` on or after the ISO day `since`, newest day then latest noted, archived people out. */
	listGivenForOccasionVisibleTo(
		viewer: Viewer,
		occasion: GiftOccasionPreset,
		since: string
	): Promise<GivenGift[]>;
	/** As `listOpenIdeasVisibleTo`, with the bought ones too: what *Nachtragen…* may tick (§2.25.14). */
	listPlannedVisibleTo(viewer: Viewer): Promise<IdeaWithBirth<OpenIdea>[]>;
	/** One keyset page of given and received gifts, newest day then latest noted, the story's order (docs/dev/02 §2.23); never ideas. */
	listStoryPageForContactVisibleTo(
		viewer: Viewer,
		contactId: string,
		opts: { limit: number; before?: GiftStoryCursor }
	): Promise<DatedGift[]>;
	/** The bought gifts the viewer may see on `contactIds`, oldest bought first (§2.25.9). */
	listBoughtVisibleTo(viewer: Viewer, contactIds: readonly string[]): Promise<BoughtGift[]>;
	/** The places the viewer's visible gifts were stored at, latest used first, each once (D20). */
	listStoredPlacesVisibleTo(viewer: Viewer): Promise<string[]>;
	/** Every gift of a group, also those the viewer may not see: only `givesSurpriseAway` asks. */
	listRecipientsOf(householdId: string, groupId: string): Promise<GroupHolder[]>;
}

/** Collaborators the use-cases need, injected by the composition root. */
export interface GiftDeps {
	gifts: GiftRepository;
	/** Who may be kept from a surprise (§2.25.10). */
	ownPeople: OwnPersonReads;
	/** Whose children count as the household's (the Ready line). */
	kinship: KinshipGraphReads;
	contacts: ContactLookup;
	ids: IdGenerator;
	clock: Clock;
}

/** The member doing it. */
export type GiftActor = IdeaActor;

/** What a gift says, as a form or a command hands it over. */
export interface GiftContent {
	title: string;
	note: string | null;
	url: string | null;
	givenOn: string | null;
	occasion: string | null;
	visibility: Visibility;
	/** Kept from the person it is for (§2.25.10); absent on an older command — no, or as it was. */
	hiddenFromRecipient?: boolean;
	/** An idea's when; absent on a command from before whens — *now*, or as it was on an edit. */
	when?: When | null;
	/** Absent on a command from before values: none, or as it was on an edit; null clears it. */
	value?: number | null;
}

export interface AddGiftInput extends GiftContent {
	contactId: string;
	state: Exclude<GiftState, 'bought'>;
	/** Who gives it; absent or null for *us*, and never asked of a gift received. */
	giver?: GiverChoice | null;
	/** Those giving with the first, in the order named; ignored where nobody gives. */
	coGivers?: GiverChoice[];
}

export interface EditGiftInput extends GiftContent {
	contactId: string;
	giftId: string;
}

export interface MarkGiftGivenInput {
	contactId: string;
	giftId: string;
	givenOn: string;
	occasion: string | null;
}

export interface AnswerIdeaWhenInput {
	contactId: string;
	giftId: string;
	when: When | null;
}

export interface RemoveGiftInput {
	contactId: string;
	giftId: string;
}

/** A gift that cannot be stored as asked: no title, no real day, a link that is not one. */
export class InvalidGiftError extends TranslatableError {
	constructor(message: Phrase) {
		super(message, 'InvalidGiftError');
	}
}

/** The gift is not one the member can see (any more): removed, or made private by its author. */
export class GiftGoneError extends TranslatableError {
	constructor() {
		super(phrase('errors.gift.gone'), 'GiftGoneError');
	}
}

/** A gift's title, required. */
export const titleOf = (raw: string): string =>
	requiredTitle(raw, () => new InvalidGiftError(phrase('errors.gift.needTitle')));

/** A gift's link, a web address or none. */
export const urlOf = (raw: string | null): string | null =>
	webLinkOf(raw, () => new InvalidGiftError(phrase('errors.gift.badLink')));

/** The day a given or received gift needs; an idea or a bought one has none. */
function dayOf(state: GiftState, raw: string | null): string | null {
	if (!hasGiftDay(state)) return null;
	const day = (raw ?? '').trim();
	if (!FULL_DATE_SHAPE.test(day)) throw new InvalidGiftError(phrase('errors.gift.needDay'));
	if (!isRealCalendarDay(day)) throw new InvalidGiftError(phrase('errors.gift.noSuchDay', { day }));
	return day;
}

/** The when an idea for someone born so may keep, checked against the household's day. */
export const whenOf = (when: When | null, birth: PartialDate | null, today: string): When | null =>
	checkedWhen(when, birth, today, (message) => new InvalidGiftError(message));

/** What a gift says once its content is checked, for its state. */
function checkedContent(state: GiftState, content: GiftContent) {
	return {
		title: titleOf(content.title),
		note: orNull(content.note),
		url: urlOf(content.url),
		givenOn: dayOf(state, content.givenOn),
		// The occasion belongs to the day; an idea is asked for it when it is given.
		occasion: hasGiftDay(state) ? orNull(content.occasion) : null
	};
}

/** The givers as stored: visible people other than the recipient and/or the household, which then comes first; a gift received names nobody. */
export async function giverOf(
	deps: Pick<GiftDeps, 'contacts'>,
	actor: GiftActor,
	gift: Pick<Gift, 'contactId' | 'state'>,
	choice: GiverChoice | null | undefined,
	together: readonly GiverChoice[] = []
): Promise<StoredGiver & Pick<Gift, 'giverName'>> {
	if (!choice || gift.state === 'received') return NO_GIVER;
	const people: { id: string; displayName: string }[] = [];
	let household = false;
	for (const one of [choice, ...together]) {
		if ('household' in one) {
			household = true;
			continue;
		}
		if (one.contactId === gift.contactId) {
			throw new InvalidGiftError(phrase('errors.gift.giverIsRecipient'));
		}
		if (people.some((seen) => seen.id === one.contactId)) continue;
		const found = await deps.contacts.findByIdVisibleTo(viewerOf(actor), one.contactId);
		if (!found) throw new InvalidGiftError(phrase('errors.gift.giverGone'));
		people.push(found);
	}
	// With the household, it gives first and every person sits beside it.
	const first = household ? undefined : people[0];
	const rest = household ? people : people.slice(1);
	return {
		...NO_GIVER,
		giverIsHousehold: household,
		giverContactId: first?.id ?? null,
		giverName: first?.displayName ?? null,
		coGivers: rest.map((one) => ({ contactId: one.id, name: one.displayName, leftName: null }))
	};
}

/** Whether a gift is kept from the person it is for (`keptFromPerson`). */
export const hiddenOf = (
	deps: Pick<GiftDeps, 'ownPeople'>,
	author: GiftActor,
	contactId: string,
	visibility: Visibility,
	asked: boolean
): Promise<boolean> =>
	keptFromPerson(
		deps.ownPeople,
		author,
		contactId,
		visibility,
		asked,
		() => new InvalidGiftError(phrase('errors.gift.ownSurprise'))
	);

export async function requireVisibleGift(
	deps: Pick<GiftDeps, 'gifts'>,
	actor: GiftActor,
	contactId: string,
	giftId: string
): Promise<Gift> {
	const gift = await deps.gifts.findVisibleTo(viewerOf(actor), contactId, giftId);
	if (!gift) throw new GiftGoneError();
	return gift;
}

/** Note a gift for a person the author can see: an idea, or one given or received. */
export async function addGift(
	deps: GiftDeps,
	author: GiftActor,
	input: AddGiftInput
): Promise<{ giftId: string }> {
	const birth = await birthOfVisible(deps.contacts, author, input.contactId);
	const content = checkedContent(input.state, input);
	const now = deps.clock.now();
	// Only an idea waits; what was given or received happened.
	const when =
		input.state === 'idea' ? whenOf(input.when ?? null, birth, todayFor(deps.clock)) : null;
	const giftId = deps.ids.next();
	await deps.gifts.insert({
		id: giftId,
		contactId: input.contactId,
		createdBy: author.userId,
		visibility: input.visibility,
		hiddenFromRecipient: await hiddenOf(
			deps,
			author,
			input.contactId,
			input.visibility,
			input.hiddenFromRecipient ?? false
		),
		state: input.state,
		...content,
		when,
		whenCheckedOn: null,
		groupId: null,
		storedAt: null,
		value: input.value ?? null,
		stockItemId: null,
		...(await giverOf(deps, author, input, input.giver, input.coGivers)),
		createdAt: now,
		updatedAt: now
	});
	return { giftId };
}

/** Rewrite what a gift says. Its state stays; only its author may change who sees it. */
export async function editGift(
	deps: GiftDeps,
	editor: GiftActor,
	input: EditGiftInput
): Promise<{ giftId: string }> {
	const gift = await requireVisibleGift(deps, editor, input.contactId, input.giftId);
	// A when left as it was stays, even once its day is over; a new one must still be ahead.
	const asked = input.when === undefined ? gift.when : input.when;
	const today = todayFor(deps.clock);
	// A bought gift still has a when (§2.25.9); a given or received one never gets one.
	const kept = hasGiftDay(gift.state) || sameWhen(asked, gift.when);
	const mine = gift.createdBy === editor.userId;
	const visibility = mine ? input.visibility : gift.visibility;
	const asksHidden = mine
		? (input.hiddenFromRecipient ?? gift.hiddenFromRecipient)
		: gift.hiddenFromRecipient;
	// Only a surprise asked for anew is checked; one already kept stays as it is.
	const hidden =
		asksHidden && gift.hiddenFromRecipient
			? visibility === 'shared'
			: await hiddenOf(deps, editor, gift.contactId, visibility, asksHidden);
	const when = kept
		? gift.when
		: whenOf(asked, await birthOfVisible(deps.contacts, editor, gift.contactId), today);
	await deps.gifts.update(editor.householdId, {
		...gift,
		...checkedContent(gift.state, input),
		value: input.value === undefined ? gift.value : input.value,
		when,
		// A when chosen anew is an answer too: *later* is not asked about again straight away.
		whenCheckedOn: kept ? gift.whenCheckedOn : today,
		visibility,
		hiddenFromRecipient: hidden,
		updatedAt: deps.clock.now()
	});
	return { giftId: gift.id };
}

/** An idea given, or a bought one handed over (§2.25, §2.25.9): the same record, now with its day. */
export async function markGiftGiven(
	deps: GiftDeps,
	actor: GiftActor,
	input: MarkGiftGivenInput
): Promise<{ giftId: string }> {
	const gift = await requireVisibleGift(deps, actor, input.contactId, input.giftId);
	if (hasGiftDay(gift.state)) throw new InvalidGiftError(phrase('errors.gift.alreadyGiven'));
	await deps.gifts.update(actor.householdId, {
		...gift,
		state: 'given',
		givenOn: dayOf('given', input.givenOn),
		occasion: orNull(input.occasion),
		when: null,
		whenCheckedOn: null,
		updatedAt: deps.clock.now()
	});
	return { giftId: gift.id };
}

/** *Still current?* answered (docs/dev/02 §2.25.8): kept as a plain idea, or given a new when checked against today; removing it is `removeGift`. */
export async function answerIdeaWhen(
	deps: GiftDeps,
	actor: GiftActor,
	input: AnswerIdeaWhenInput
): Promise<{ giftId: string }> {
	const gift = await requireVisibleGift(deps, actor, input.contactId, input.giftId);
	if (gift.state !== 'idea') throw new InvalidGiftError(phrase('errors.gift.alreadyGiven'));
	const today = todayFor(deps.clock);
	const when =
		input.when === null
			? null
			: whenOf(input.when, await birthOfVisible(deps.contacts, actor, gift.contactId), today);
	await deps.gifts.update(actor.householdId, {
		...gift,
		when,
		whenCheckedOn: today,
		updatedAt: deps.clock.now()
	});
	return { giftId: gift.id };
}

/** Remove a gift the member can see. */
export async function removeGift(
	deps: GiftDeps,
	actor: GiftActor,
	input: RemoveGiftInput
): Promise<{ giftId: string }> {
	const gift = await requireVisibleGift(deps, actor, input.contactId, input.giftId);
	if (
		gift.groupId !== null &&
		(await givesSurpriseAway(
			{ recipients: deps.gifts, ownPeople: deps.ownPeople },
			actor.householdId,
			gift.groupId,
			new Map([[gift.id, null]])
		))
	)
		throw new InvalidGiftError(phrase('errors.giftGroup.surpriseStays'));
	await deps.gifts.remove(actor.householdId, gift.id);
	return { giftId: gift.id };
}

/** The gifts on a person the viewer may see. */
export async function listGiftsForContact(
	deps: Pick<GiftDeps, 'gifts'>,
	viewer: Viewer,
	contactId: string
): Promise<ListedGift[]> {
	return deps.gifts.listForContactVisibleTo(viewer, contactId);
}

/** The gifts a person gives, as the viewer may see them (docs/dev/02 §2.25.15). */
export async function listGiftsGivenBy(
	deps: Pick<GiftDeps, 'gifts'>,
	viewer: Viewer,
	giverId: string
): Promise<GivenGift[]> {
	return deps.gifts.listGivenByVisibleTo(viewer, giverId);
}

/** The gifts given for an occasion since a day, `since` included, as the viewer may see them. */
export async function listGiftsGivenForOccasion(
	deps: Pick<GiftDeps, 'gifts'>,
	viewer: Viewer,
	{ occasion, since }: { occasion: GiftOccasionPreset; since: string }
): Promise<GivenGift[]> {
	return deps.gifts.listGivenForOccasionVisibleTo(viewer, occasion, since);
}

/** Whether an open idea still waits for its time, so only its person's card shows it (§2.25.8). */
export function ideaWaits(
	idea: Pick<Gift, 'state' | 'when' | 'whenCheckedOn' | 'createdAt'>,
	birth: PartialDate | null,
	today: string
): boolean {
	return idea.state === 'idea' && waitsOn(idea, birth, today);
}

/** The visible open ideas per person, less those still waiting; a person with none is left out. */
export async function countOpenIdeas(
	deps: Pick<GiftDeps, 'gifts' | 'clock'>,
	viewer: Viewer,
	contactIds: readonly string[]
): Promise<Map<string, number>> {
	const today = todayFor(deps.clock);
	const counts = new Map<string, number>();
	for (const idea of await deps.gifts.listOpenIdeaWhensVisibleTo(viewer, [
		...new Set(contactIds)
	])) {
		if (waitsOn(idea, idea.birth, today)) continue;
		counts.set(idea.contactId, (counts.get(idea.contactId) ?? 0) + 1);
	}
	return counts;
}

/** Every visible open idea with its person (docs/dev/02 §2.25.6), each placed against its when so the waiting ones can fold away. */
export async function listOpenIdeas(
	deps: Pick<GiftDeps, 'gifts' | 'clock'>,
	viewer: Viewer
): Promise<(OpenIdea & { whenState: WhenState | null })[]> {
	const today = todayFor(deps.clock);
	const ideas = await deps.gifts.listOpenIdeasVisibleTo(viewer);
	const listed = ideas.map(({ birth, ...idea }) => ({
		idea: { ...idea, whenState: ideaState(idea, birth, today) },
		// '~' sorts after every ISO day by code point, so *later* comes last.
		due: idea.when ? (whenDay(idea.when, birth)?.on ?? '~') : '~'
	}));
	const waits = (entry: (typeof listed)[number]) => entry.idea.whenState?.kind === 'waiting';
	// The waiting ones soonest first, after the rest, as on the Gifts card (§2.25.8).
	const waiting = listed.filter(waits).sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
	return [...listed.filter((entry) => !waits(entry)), ...waiting].map((entry) => entry.idea);
}
