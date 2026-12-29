import { todayFor } from '../../../dates/today';
import { GIFT_GROUP_MAX_RECIPIENTS } from '../../../gifts/group-plan';
import { hasGiftDay } from '../../../gifts/gifts';
import { awaitsGiver } from '../../../gifts/group-panel';
import { phrase } from '../../../i18n/phrase';
import { checkWhen } from '../../../when/resolve';
import { sameWhen, type When } from '../../../when/when';
import { giverViewOf } from '../../../gifts/giver';
import type { Viewer } from '../../access/visibility';
import {
	groupIdeaFor,
	keepEstimates,
	planRecipients,
	refuseOwnSurprise,
	type GiftGroupDeps,
	type GroupGift,
	type GroupRecipientInput,
	type SkippedRecipient,
	type VisibleGiftGroup
} from './gift-groups';
import { givesSurpriseAway } from './surprise-group';
import { orNull, viewerOf } from '../shared/idea-on-person';
import {
	GiftGoneError,
	giverOf,
	InvalidGiftError,
	titleOf,
	urlOf,
	type Gift,
	type GiftActor,
	type GiverChoice
} from './gifts';

// Following a group up (docs/dev/02 §2.25.11): who has it, who is still to get it, and the rest.

export interface GiftGroupRef {
	groupId: string;
}

export interface GroupGiftRef extends GiftGroupRef {
	giftId: string;
}

export interface AddToGiftGroupInput extends GiftGroupRef {
	recipients: readonly GroupRecipientInput[];
}

export interface EditGiftGroupInput extends GiftGroupRef {
	/** Only this person's gift; absent: the group and every gift of it still open. */
	giftId?: string;
	title: string;
	note: string | null;
	url: string | null;
	/** Absent: the when stays as it is. */
	when?: When | null;
}

const isOpen = (gift: Gift) => !hasGiftDay(gift.state);

async function requireGroup(
	deps: Pick<GiftGroupDeps, 'groups'>,
	actor: GiftActor,
	groupId: string
): Promise<VisibleGiftGroup> {
	const found = await deps.groups.findVisibleTo(viewerOf(actor), groupId);
	if (!found) throw new GiftGoneError();
	return found;
}

function requireMember(found: VisibleGiftGroup, giftId: string): GroupGift {
	const gift = found.gifts.find((g) => g.id === giftId);
	if (!gift) throw new GiftGoneError();
	return gift;
}

/** Strip what the panel adds before a gift is stored again. */
function stored({ contactName: _name, birth: _birth, ...gift }: GroupGift): Gift {
	return gift;
}

/** The groups on this person's card, each with everyone in it the viewer may see. */
export function readGiftGroupsOf(
	deps: Pick<GiftGroupDeps, 'groups'>,
	viewer: Viewer,
	contactId: string
): Promise<VisibleGiftGroup[]> {
	return deps.groups.listForContactVisibleTo(viewer, contactId);
}

/** These groups as the viewer sees them, for `/gifts`' *also for* lines. */
export function readGiftGroups(
	deps: Pick<GiftGroupDeps, 'groups'>,
	viewer: Viewer,
	groupIds: readonly string[]
): Promise<VisibleGiftGroup[]> {
	return deps.groups.listVisibleTo(viewer, groupIds);
}

/** Add people to a group: each gets its idea at the group's when, worked out for them (F11). */
export async function addToGiftGroup(
	deps: GiftGroupDeps,
	author: GiftActor,
	input: AddToGiftGroupInput
): Promise<{ groupId: string; giftIds: string[]; skipped: SkippedRecipient[] }> {
	const found = await requireGroup(deps, author, input.groupId);
	if (input.recipients.length === 0 || input.recipients.length > GIFT_GROUP_MAX_RECIPIENTS)
		throw new InvalidGiftError(phrase('errors.giftGroup.recipients'));
	// Someone who still has it open needs no second one.
	const holding = new Set(found.gifts.filter(isOpen).map((g) => g.contactId));
	const asked = input.recipients.filter((r) => !holding.has(r.contactId));
	if (asked.length === 0) return { groupId: found.group.id, giftIds: [], skipped: [] };

	const planned = await planRecipients(deps, author, found.group.when, asked);
	if (planned.fitting.length === 0) throw new InvalidGiftError(phrase('errors.giftGroup.nobody'));
	if (found.group.hiddenFromRecipients) await refuseOwnSurprise(deps, author, planned.fitting);
	const now = deps.clock.now();
	const gifts = planned.fitting.map((plan) => groupIdeaFor(deps, author, found.group, plan, now));
	await deps.groups.write({ insert: gifts });
	await keepEstimates(deps, author, planned, now);
	return { groupId: found.group.id, giftIds: gifts.map((g) => g.id), skipped: planned.skipped };
}

/** Changes a group: for one person, only their open gift, and a when that does not fit them is refused; for all, each open idea is retimed, and one the new when misfits keeps its own, named in `kept` (D6). */
export async function editGiftGroup(
	deps: GiftGroupDeps,
	editor: GiftActor,
	input: EditGiftGroupInput
): Promise<{ groupId: string; giftIds: string[]; kept: string[] }> {
	const found = await requireGroup(deps, editor, input.groupId);
	const content = { title: titleOf(input.title), note: orNull(input.note), url: urlOf(input.url) };
	const today = todayFor(deps.clock);
	const now = deps.clock.now();

	if (input.giftId !== undefined) {
		const gift = requireMember(found, input.giftId);
		if (!isOpen(gift)) throw new InvalidGiftError(phrase('errors.gift.alreadyGiven'));
		const asked = input.when === undefined ? gift.when : input.when;
		const keep = gift.state !== 'idea' || sameWhen(asked, gift.when);
		const check = keep ? null : checkWhen(asked, gift.birth, today);
		if (check && !check.ok) throw new InvalidGiftError(phrase(`errors.when.${check.problem}`));
		const updated: Gift = {
			...stored(gift),
			...content,
			when: check ? check.when : gift.when,
			whenCheckedOn: check ? today : gift.whenCheckedOn,
			updatedAt: now
		};
		await deps.groups.write({ update: [updated] });
		return { groupId: found.group.id, giftIds: [gift.id], kept: [] };
	}

	const when = input.when === undefined ? found.group.when : input.when;
	const retime = !sameWhen(when, found.group.when);
	const kept: string[] = [];
	const update = found.gifts.filter(isOpen).map((gift): Gift => {
		const base = { ...stored(gift), ...content, updatedAt: now };
		// A bought gift keeps the time it was bought for.
		if (!retime || gift.state !== 'idea') return base;
		const check = checkWhen(when, gift.birth, today);
		if (!check.ok) {
			kept.push(gift.contactId);
			return base;
		}
		return { ...base, when: check.when, whenCheckedOn: today };
	});
	await deps.groups.write({
		group: { ...found.group, ...content, when, updatedAt: now },
		update
	});
	return { groupId: found.group.id, giftIds: update.map((g) => g.id), kept };
}

export interface AssignGiftGroupGiverInput extends GiftGroupRef {
	giver: GiverChoice;
	coGivers?: GiverChoice[] | undefined;
	/** Kept from the members the gifts are for; only their author decides, absent keeps each as it is. */
	hiddenFromRecipient?: boolean | undefined;
}

/** Who gives every idea of the group nobody gives yet; a bought, given or taken one stays (§2.25.11). */
export async function assignGiftGroupGiver(
	deps: Pick<GiftGroupDeps, 'groups' | 'contacts' | 'ownPeople' | 'clock'>,
	actor: GiftActor,
	input: AssignGiftGroupGiverInput
): Promise<{ groupId: string; giftIds: string[] }> {
	const found = await requireGroup(deps, actor, input.groupId);
	const waiting = found.gifts.filter((g) => awaitsGiver({ state: g.state, giver: giverViewOf(g) }));
	if (waiting.length === 0) throw new InvalidGiftError(phrase('errors.giftGroup.noneToGive'));
	const now = deps.clock.now();
	// A surprise for one of them covers all that is set, or a sibling's card would tell (§2.25.11).
	let surprises = false;
	for (const { contactId } of waiting) {
		const member = await deps.ownPeople.memberWhoseOwnPerson(actor.householdId, contactId);
		if (member !== null && member !== actor.userId) surprises = true;
	}
	const update: Gift[] = [];
	for (const gift of waiting) {
		const givers = await giverOf(deps, actor, gift, input.giver, input.coGivers);
		let hidden = gift.hiddenFromRecipient;
		if (surprises && input.hiddenFromRecipient !== undefined && gift.createdBy === actor.userId) {
			const member = await deps.ownPeople.memberWhoseOwnPerson(actor.householdId, gift.contactId);
			// Nobody keeps their own from themselves (§2.25.10).
			if (member !== actor.userId)
				hidden = gift.visibility === 'shared' && input.hiddenFromRecipient;
		}
		update.push({ ...stored(gift), ...givers, hiddenFromRecipient: hidden, updatedAt: now });
	}
	// One added later is kept from them too, or that card would tell.
	const keeps =
		surprises && input.hiddenFromRecipient === true && update.some((g) => g.hiddenFromRecipient);
	const group = keeps ? { ...found.group, hiddenFromRecipients: true, updatedAt: now } : undefined;
	await deps.groups.write({ ...(group && { group }), update });
	return { groupId: found.group.id, giftIds: update.map((g) => g.id) };
}

/** Every idea of the group bought at once (§2.25.9); a bought or given one stays as it is. */
export async function markGiftGroupBought(
	deps: Pick<GiftGroupDeps, 'groups' | 'clock'>,
	actor: GiftActor,
	input: GiftGroupRef
): Promise<{ groupId: string; giftIds: string[] }> {
	const found = await requireGroup(deps, actor, input.groupId);
	const now = deps.clock.now();
	const update = found.gifts
		.filter((g) => g.state === 'idea')
		.map((g): Gift => ({ ...stored(g), state: 'bought', updatedAt: now }));
	await deps.groups.write({ update });
	return { groupId: found.group.id, giftIds: update.map((g) => g.id) };
}

/** Remove every gift of the group still open; the given ones stay in it. */
export async function removeOpenOfGiftGroup(
	deps: Pick<GiftGroupDeps, 'groups' | 'ownPeople'>,
	actor: GiftActor,
	input: GiftGroupRef
): Promise<{ groupId: string; giftIds: string[] }> {
	const found = await requireGroup(deps, actor, input.groupId);
	const remove = found.gifts.filter(isOpen).map((g) => g.id);
	const gone = new Map(remove.map((id) => [id, null]));
	const sight = { recipients: deps.groups, ownPeople: deps.ownPeople };
	if (await givesSurpriseAway(sight, actor.householdId, found.group.id, gone))
		throw new InvalidGiftError(phrase('errors.giftGroup.surpriseStays'));
	await deps.groups.write({ remove });
	return { groupId: found.group.id, giftIds: remove };
}

/** The group is what keeps a surprise's other gifts from a member it is for (`giftVisibleTo`), so it stays whole (§2.25.11). */
async function refuseGivingAway(
	deps: Pick<GiftGroupDeps, 'groups' | 'ownPeople'>,
	actor: GiftActor,
	groupId: string
): Promise<void> {
	// Not only what the actor sees: they may be the very member the others are kept from.
	const gifts = await deps.groups.listRecipientsOf(actor.householdId, groupId);
	for (const { id, contactId } of gifts) {
		if (!gifts.some((other) => other.id !== id && other.hiddenFromRecipient)) continue;
		if ((await deps.ownPeople.memberWhoseOwnPerson(actor.householdId, contactId)) !== null)
			throw new InvalidGiftError(phrase('errors.giftGroup.surpriseStays'));
	}
}

/** Let every gift of the group go on alone; the group goes with them. */
export async function dissolveGiftGroup(
	deps: Pick<GiftGroupDeps, 'groups' | 'ownPeople'>,
	actor: GiftActor,
	input: GiftGroupRef
): Promise<{ groupId: string; giftIds: string[] }> {
	const found = await requireGroup(deps, actor, input.groupId);
	await refuseGivingAway(deps, actor, found.group.id);
	const release = found.gifts.map((g) => g.id);
	await deps.groups.write({ release });
	return { groupId: found.group.id, giftIds: release };
}

/** Let one gift go on alone, out of the group. */
export async function detachFromGiftGroup(
	deps: Pick<GiftGroupDeps, 'groups' | 'ownPeople'>,
	actor: GiftActor,
	input: GroupGiftRef
): Promise<{ groupId: string; giftId: string }> {
	const found = await requireGroup(deps, actor, input.groupId);
	const gift = requireMember(found, input.giftId);
	await refuseGivingAway(deps, actor, found.group.id);
	await deps.groups.write({ release: [gift.id] });
	return { groupId: found.group.id, giftId: gift.id };
}
