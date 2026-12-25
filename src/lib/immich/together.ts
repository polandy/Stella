import { otherEndRole, type RoleTerm } from '../relationships/roles';
import { FORMER_RELATIONSHIP_STATUS, type TieStatus } from '../relationships/status';

// Photos of two people together (docs/dev/02 §2.24.8); the server lists them for any two visible linked people, revealing nothing either strip would not.

/** The ties a *Together* chip sits on: a couple, or a parent and a child, from either end. */
const TOGETHER_ROLES: ReadonlySet<RoleTerm> = new Set<RoleTerm>([
	'spouse',
	'partner',
	'parent',
	'child'
]);

/** A row of the People card, as far as *Together* needs it. */
interface TogetherTie {
	otherContactId: string;
	typeKey: string;
	side?: 'forward' | 'reverse';
	reading: TieStatus;
}

/** Not for a former couple, but still for a widowed one: a former couple's photos together are no one's to put forward. */
export function offersTogether(tie: TogetherTie): boolean {
	if (tie.reading === FORMER_RELATIONSHIP_STATUS) return false;
	const role = otherEndRole(tie);
	return role !== null && TOGETHER_ROLES.has(role);
}

/** Asked about: the viewer's own person first, then partners, parents and children, each once, never the page's person. */
export function togetherCandidates(input: {
	pageContactId: string;
	selfContactId: string | null;
	ties: readonly TogetherTie[];
}): string[] {
	const ids = [
		...(input.selfContactId === null ? [] : [input.selfContactId]),
		...input.ties.filter(offersTogether).map((tie) => tie.otherContactId)
	];
	return [...new Set(ids)].filter((id) => id !== input.pageContactId);
}

/** What the strip can show: the person's own photos, or those of them with someone. */
export type StripView =
	| { kind: 'own' }
	/** *You and Julia*: with the viewer's own person. */
	| { kind: 'withYou'; contactId: string }
	/** *Julia and Bert*: with someone a relationship row asked for. */
	| { kind: 'withOther'; contactId: string };

/** *You and Julia* when the viewer is linked; another pair only once its *Together* was asked, kept while the page is open so the strip does not grow a chip per relative. */
export function stripViews(input: {
	pageContactId: string;
	selfContactId: string | null;
	/** The people the server found linked, and seen, among `togetherCandidates`. */
	togetherWith: readonly string[];
	/** The pair the last *Together* tapped on a relationship row asked for, if any. */
	askedByRow: string | null;
}): StripView[] {
	const offered = (id: string | null): id is string =>
		id !== null && id !== input.pageContactId && input.togetherWith.includes(id);
	const views: StripView[] = [{ kind: 'own' }];
	if (offered(input.selfContactId)) views.push({ kind: 'withYou', contactId: input.selfContactId });
	if (offered(input.askedByRow) && input.askedByRow !== input.selfContactId) {
		views.push({ kind: 'withOther', contactId: input.askedByRow });
	}
	return views;
}

/** The view the strip shows for a choice: that pair when it is offered, else their own photos. */
export function viewShown(views: readonly StripView[], chosen: string | null): StripView {
	return views.find((view) => view.kind !== 'own' && view.contactId === chosen) ?? { kind: 'own' };
}
