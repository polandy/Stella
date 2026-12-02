import type { KinshipGraph } from '../../../kinship/kinship';
import { evaluate } from '../../../suggestions/engine';
import { pairKey, type Dismissal } from '../../../suggestions/claims';
import type { LinkSuggestion, Relation } from '../../../suggestions/types';
import { buildView } from '../../../suggestions/view';
import type { Viewer } from '../../access/visibility';
import type { Clock } from '../../clock';
import type { IdGenerator } from '../../id';

// A review asks the rules on demand, so claims from links entered before them are reachable; the log keeps a *no*, or it re-offers forever (docs/dev/04 ADR-117).

/** The primary links this viewer may see, with their ends (docs/dev/02 §2.4.1, docs/dev/03 §3.7); a review needs nothing else. */
export interface KinshipGraphReads {
	loadKinshipGraphVisibleTo(viewer: Viewer): Promise<KinshipGraph>;
}

/** A declined claim on its way to storage. */
export interface NewDismissal extends Dismissal {
	id: string;
	householdId: string;
	dismissedBy: string;
}

/** The household's log of declined claims (docs/dev/03 §3.9). */
export interface SuggestionDismissalRepository {
	/** Every claim this viewer's household has declined. */
	listForHousehold(viewer: Viewer): Promise<Dismissal[]>;
	/** Records the *no*. A claim already declined stays as it was — one answer, one row. */
	dismiss(entry: NewDismissal): Promise<void>;
	/** Takes the *no* back; false when there was nothing to take back. */
	restore(viewer: Viewer, relation: Relation, pair: string): Promise<boolean>;
}

/** Narrower than `SuggestionReviewDeps` on purpose: a read has no business holding a port it could write a dismissal through. */
export interface SuggestionReviewSource {
	kinship: KinshipGraphReads;
	dismissals: Pick<SuggestionDismissalRepository, 'listForHousehold'>;
}

export interface SuggestionReviewDeps extends SuggestionReviewSource {
	dismissals: SuggestionDismissalRepository;
	ids: IdGenerator;
	clock: Clock;
}

/** A suggested link with the names the interface needs to phrase it. */
export interface ProposedLink extends LinkSuggestion {
	fromName: string;
	toName: string;
}

/** The claim a member is answering: this relation, over these two people. */
export interface SuggestedClaim {
	relation: Relation;
	fromId: string;
	toId: string;
}

/** Puts the two display names on a suggestion, which is all the edge is missing. */
export function nameProposals(
	suggestions: readonly LinkSuggestion[],
	nameOf: (id: string) => string
): ProposedLink[] {
	return suggestions.map((suggestion) => ({
		...suggestion,
		fromName: nameOf(suggestion.fromId),
		toName: nameOf(suggestion.toId)
	}));
}

/** What stands around `subjectId` now (§6.5), asked for; nothing is stored, so leaving a row alone is free of consequence. */
export async function reviewPerson(
	deps: SuggestionReviewSource,
	viewer: Viewer,
	subjectId: string,
	options: { includeDismissed?: boolean } = {}
): Promise<ProposedLink[]> {
	const [graph, dismissals] = await Promise.all([
		deps.kinship.loadKinshipGraphVisibleTo(viewer),
		deps.dismissals.listForHousehold(viewer)
	]);
	return reviewPersonIn(graph, dismissals, subjectId, options);
}

/** `reviewPerson` over a graph and a dismissal log already read for the same viewer. */
export function reviewPersonIn(
	graph: KinshipGraph,
	dismissals: readonly Dismissal[],
	subjectId: string,
	options: { includeDismissed?: boolean } = {}
): ProposedLink[] {
	const view = buildView(graph, dismissals);
	if (!view.has(subjectId)) return [];
	const found = evaluate({ kind: 'person-reviewed', subjectId }, view, options);
	return nameProposals(found, view.nameOf);
}

/** The same across everyone the viewer sees (§6.6), reaching families nobody opened; `oneRowPerClaim` keeps a claim from both ends one question. */
export async function reviewHousehold(
	deps: SuggestionReviewSource,
	viewer: Viewer,
	options: { includeDismissed?: boolean } = {}
): Promise<ProposedLink[]> {
	const [graph, dismissals] = await Promise.all([
		deps.kinship.loadKinshipGraphVisibleTo(viewer),
		deps.dismissals.listForHousehold(viewer)
	]);
	const view = buildView(graph, dismissals);
	return nameProposals(evaluate({ kind: 'household-reviewed' }, view, options), view.nameOf);
}

/** Declines a claim for good (§6.4); both people must be in the viewer's graph, so a hand-written form cannot answer about others. False: nothing written. */
export async function dismissSuggestion(
	deps: SuggestionReviewDeps,
	viewer: Viewer,
	claim: SuggestedClaim
): Promise<boolean> {
	const view = buildView(await deps.kinship.loadKinshipGraphVisibleTo(viewer));
	if (!view.has(claim.fromId) || !view.has(claim.toId)) return false;

	await deps.dismissals.dismiss({
		id: deps.ids.next(),
		householdId: viewer.householdId,
		relation: claim.relation,
		pairKey: pairKey(claim.fromId, claim.toId),
		dismissedBy: viewer.id,
		dismissedAt: deps.clock.now()
	});
	return true;
}

/** Takes a *no* back, offered again on the next review (§6.5): a dismissal is never a silent permanent veto. */
export async function restoreSuggestion(
	deps: Pick<SuggestionReviewDeps, 'dismissals'>,
	viewer: Viewer,
	claim: SuggestedClaim
): Promise<boolean> {
	return deps.dismissals.restore(viewer, claim.relation, pairKey(claim.fromId, claim.toId));
}
