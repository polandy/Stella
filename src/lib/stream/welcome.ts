import { newPersonHref } from '../people/new-person';

// The first-run card names the three ways in for an empty household (docs/dev/02 §2.22.3).

/** The steps the card can offer, in the order it offers them. */
export type WelcomeStepId = 'self' | 'import' | 'add';

export interface WelcomeStep {
	id: WelcomeStepId;
	href: string;
	done: boolean;
}

/** What the card is decided from: who the member can see, who they are, and whether they run it. */
export interface HouseholdSoFar {
	/** Visible people without the archived, or any two: two ids tell whether anyone besides the member exists. */
	peopleIds: readonly string[];
	selfContactId: string | null;
	/** The Monica import is admin-only (docs/dev/02 §2.16), so only an admin is offered it. */
	isAdmin: boolean;
}

/** The steps, or null: shown while the household holds only the member, so it does not vanish when its first step is done. */
export function welcomeSteps(household: HouseholdSoFar): WelcomeStep[] | null {
	const { peopleIds, selfContactId, isAdmin } = household;
	const hasAddedThemselves = selfContactId !== null && peopleIds.includes(selfContactId);
	const othersThere = peopleIds.length - (hasAddedThemselves ? 1 : 0);
	if (othersThere > 0) return null;

	const steps: WelcomeStep[] = [
		{ id: 'self', href: newPersonHref({ self: true }), done: hasAddedThemselves }
	];
	if (isAdmin) steps.push({ id: 'import', href: '/settings/import', done: false });
	steps.push({ id: 'add', href: newPersonHref(), done: false });
	return steps;
}
