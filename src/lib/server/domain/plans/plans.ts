import { TranslatableError } from '../../../i18n/translatable';
import { phrase, type Phrase } from '../../../i18n/phrase';
import type { PartialDate } from '../../../dates/partial-date';
import { todayFor } from '../../../dates/today';
import { whenDay } from '../../../when/resolve';
import { sameWhen, type When } from '../../../when/when';
import type { Visibility, Viewer } from '../../access/visibility';
import type { Clock } from '../../clock';
import type { IdGenerator } from '../../id';
import type { ContactLookup } from '../contacts/contacts';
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

// Visibility is a gift's (docs/dev/03 §3.7): shared unless private, a shared one keepable from the member whose own person it is with; whoever sees one may change, book, tick or remove it, only its author changes who sees it (docs/dev/02 §2.27).

export interface Plan {
	id: string;
	/** The person it is to be done with. */
	contactId: string;
	createdBy: string;
	visibility: Visibility;
	/** A shared idea kept from the member whose own person it is with; never a private one. */
	hiddenFromPerson: boolean;
	title: string;
	note: string | null;
	/** A web address only (`webLink`). */
	url: string | null;
	/** When it is meant for; null for *some time*. */
	when: When | null;
	/** When somebody fixed it (epoch ms); null while only an idea. */
	bookedAt: number | null;
	bookedBy: string | null;
	/** When it was ticked off (epoch ms); null while open. */
	doneAt: number | null;
	/** The household's ISO day it was ticked; null while open. */
	doneOn: string | null;
	doneBy: string | null;
	/** The moment written about it once done (§2.27.8); null without one or once it is deleted. */
	momentId: string | null;
	createdAt: number;
	updatedAt: number;
}

/** A done idea as the person's story reads it (docs/dev/02 §2.23); `momentId` is null unless the viewer may see that moment too. */
export type DonePlan = Plan & { doneAt: number; doneOn: string };

/** An open idea with the person it is with, as Home lists it. */
export interface OpenPlan extends Plan {
	contactName: string;
	avatarPhotoId: string | null;
	birth: PartialDate | null;
}

/** Port the domain owns; the Drizzle adapter implements it with visibility-scoped reads. */
export interface PlanRepository {
	insert(plan: Plan): Promise<void>;
	/** The idea on `contactId` the viewer may see, open or done, or null. */
	findVisibleTo(viewer: Viewer, contactId: string, planId: string): Promise<Plan | null>;
	/** Store an idea's new state; the caller found it through `findVisibleTo`. */
	update(plan: Plan): Promise<void>;
	/** Remove an idea; the caller found it through `findVisibleTo`. */
	remove(planId: string): Promise<void>;
	/** Every open idea the viewer may see on a browsed person still alive, with that person. */
	listOpenVisibleTo(viewer: Viewer): Promise<OpenPlan[]>;
	/** Every idea on a person the viewer may see, open and done, newest noted first. */
	listForContactVisibleTo(viewer: Viewer, contactId: string): Promise<Plan[]>;
	/** One page of the done ideas on a person the viewer may see, latest ticked first. */
	listStoryPageForContactVisibleTo(
		viewer: Viewer,
		contactId: string,
		opts: { limit: number; before?: { doneOn: string; doneAt: number } }
	): Promise<DonePlan[]>;
}

export interface PlanDeps {
	plans: PlanRepository;
	/** Who may be kept from a surprise. */
	ownPeople: OwnPersonReads;
	contacts: ContactLookup;
	ids: IdGenerator;
	clock: Clock;
}

export type PlanActor = IdeaActor;

/** What an idea says, as a form or a command hands it over. */
export interface PlanContent {
	title: string;
	note: string | null;
	url: string | null;
	visibility: Visibility;
	/** Kept from the person it is with; absent — no, or as it was on an edit. */
	hiddenFromPerson?: boolean;
	/** Absent — *some time* on an addition, as it was on an edit. */
	when?: When | null;
}

export interface AddPlanInput extends PlanContent {
	contactId: string;
}

export interface EditPlanInput extends PlanContent {
	contactId: string;
	planId: string;
}

/** A passed idea's answer on Home: a new when ahead, or null to keep it for *some time*. */
export interface AnswerPlanWhenInput {
	contactId: string;
	planId: string;
	/** The day gone by the question was about, as Home placed it. */
	askedOn: string;
	when: When | null;
}

/** Which idea a booking, a tick, an undo or a removal is about. */
export interface PlanRef {
	contactId: string;
	planId: string;
	/** Home's passed-outing question: the day it asked about; absent elsewhere. */
	askedOn?: string | undefined;
}

/** True when the question was about a day this idea no longer has. */
export async function movedSinceAsked(
	deps: Pick<PlanDeps, 'contacts'>,
	actor: PlanActor,
	plan: Plan,
	askedOn: string | undefined
): Promise<boolean> {
	if (askedOn === undefined) return false;
	if (plan.when === null) return true;
	const birth = await birthOfVisible(deps.contacts, actor, plan.contactId);
	return whenDay(plan.when, birth)?.on !== askedOn;
}

/** An idea that cannot be stored as asked: no line, a link that is not one, a when gone by. */
export class InvalidPlanError extends TranslatableError {
	constructor(message: Phrase) {
		super(message, 'InvalidPlanError');
	}
}

/** The idea is not one the member can see (any more): removed, or made private by its author. */
export class PlanGoneError extends TranslatableError {
	constructor() {
		super(phrase('errors.plan.gone'), 'PlanGoneError');
	}
}

/** A Done or Delete from Home's question about a day this idea no longer has: refused, so nothing says it was done. */
export class PlanMovedError extends TranslatableError {
	constructor() {
		super(phrase('errors.plan.moved'), 'PlanMovedError');
	}
}

const titleOf = (raw: string): string =>
	requiredTitle(raw, () => new InvalidPlanError(phrase('errors.plan.needTitle')));

const urlOf = (raw: string | null): string | null =>
	webLinkOf(raw, () => new InvalidPlanError(phrase('errors.plan.badLink')));

const whenOf = (when: When | null, birth: PartialDate | null, today: string): When | null =>
	checkedWhen(when, birth, today, (message) => new InvalidPlanError(message));

/** Only a shared idea can be kept from its person, and never by that person's own member. */
const hiddenOf = (
	deps: Pick<PlanDeps, 'ownPeople'>,
	author: PlanActor,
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
		() => new InvalidPlanError(phrase('errors.plan.ownSurprise'))
	);

export async function requireVisiblePlan(
	deps: Pick<PlanDeps, 'plans'>,
	actor: PlanActor,
	{ contactId, planId }: PlanRef
): Promise<Plan> {
	const plan = await deps.plans.findVisibleTo(viewerOf(actor), contactId, planId);
	if (!plan) throw new PlanGoneError();
	return plan;
}

/** Note an outing idea with a person the author can see. */
export async function addPlan(
	deps: PlanDeps,
	author: PlanActor,
	input: AddPlanInput
): Promise<{ planId: string }> {
	const birth = await birthOfVisible(deps.contacts, author, input.contactId);
	const title = titleOf(input.title);
	const url = urlOf(input.url);
	const when = whenOf(input.when ?? null, birth, todayFor(deps.clock));
	const hiddenFromPerson = await hiddenOf(
		deps,
		author,
		input.contactId,
		input.visibility,
		input.hiddenFromPerson ?? false
	);
	const now = deps.clock.now();
	const planId = deps.ids.next();
	await deps.plans.insert({
		id: planId,
		contactId: input.contactId,
		createdBy: author.userId,
		visibility: input.visibility,
		hiddenFromPerson,
		title,
		note: orNull(input.note),
		url,
		when,
		bookedAt: null,
		bookedBy: null,
		doneAt: null,
		doneOn: null,
		doneBy: null,
		momentId: null,
		createdAt: now,
		updatedAt: now
	});
	return { planId };
}

/** Rewrite what an idea says; only its author may change who sees it. */
export async function editPlan(
	deps: PlanDeps,
	editor: PlanActor,
	input: EditPlanInput
): Promise<{ planId: string }> {
	const plan = await requireVisiblePlan(deps, editor, input);
	// A when left as it was stays, even once its day is over; a new one must still be ahead.
	const asked = input.when === undefined ? plan.when : input.when;
	const when = sameWhen(asked, plan.when)
		? plan.when
		: whenOf(
				asked,
				await birthOfVisible(deps.contacts, editor, plan.contactId),
				todayFor(deps.clock)
			);
	const mine = plan.createdBy === editor.userId;
	const visibility = mine ? input.visibility : plan.visibility;
	const asksHidden = mine
		? (input.hiddenFromPerson ?? plan.hiddenFromPerson)
		: plan.hiddenFromPerson;
	// Only a surprise asked for anew is checked; one already kept stays as it is.
	const hiddenFromPerson =
		asksHidden && plan.hiddenFromPerson
			? visibility === 'shared'
			: await hiddenOf(deps, editor, plan.contactId, visibility, asksHidden);
	await deps.plans.update({
		...plan,
		title: titleOf(input.title),
		note: orNull(input.note),
		url: urlOf(input.url),
		when,
		visibility,
		hiddenFromPerson,
		updatedAt: deps.clock.now()
	});
	return { planId: plan.id };
}

/** Answers a passed idea on Home, *next year* or *some time*: the booking for the day gone by goes; one done or on another day by now stays, so a second phone's answer is harmless. */
export async function answerPlanWhen(
	deps: PlanDeps,
	actor: PlanActor,
	input: AnswerPlanWhenInput
): Promise<{ planId: string }> {
	const plan = await requireVisiblePlan(deps, actor, input);
	if (plan.doneAt !== null || plan.when === null) return { planId: plan.id };
	const birth = await birthOfVisible(deps.contacts, actor, plan.contactId);
	if (whenDay(plan.when, birth)?.on !== input.askedOn) return { planId: plan.id };
	const when = input.when === null ? null : whenOf(input.when, birth, todayFor(deps.clock));
	await deps.plans.update({
		...plan,
		when,
		bookedAt: null,
		bookedBy: null,
		updatedAt: deps.clock.now()
	});
	return { planId: plan.id };
}

/** Removes an idea the member can see; asked by a passed one's question, a done one stays and a moved one is refused. */
export async function removePlan(
	deps: PlanDeps,
	actor: PlanActor,
	ref: PlanRef
): Promise<{ planId: string }> {
	const plan = await requireVisiblePlan(deps, actor, ref);
	if (ref.askedOn !== undefined && plan.doneAt !== null) return { planId: plan.id };
	if (await movedSinceAsked(deps, actor, plan, ref.askedOn)) throw new PlanMovedError();
	await deps.plans.remove(plan.id);
	return { planId: plan.id };
}

/** Every open idea the viewer may see, for Home (`src/lib/plans/home.ts` places them). */
export async function listOpenPlans(
	deps: Pick<PlanDeps, 'plans'>,
	viewer: Viewer
): Promise<OpenPlan[]> {
	return deps.plans.listOpenVisibleTo(viewer);
}

/** The ideas on a person the viewer may see, open and done. */
export async function listPlansForContact(
	deps: Pick<PlanDeps, 'plans'>,
	viewer: Viewer,
	contactId: string
): Promise<Plan[]> {
	return deps.plans.listForContactVisibleTo(viewer, contactId);
}
