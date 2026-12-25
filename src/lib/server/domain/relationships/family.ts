import type { GraphModel } from '../../../graph/model/types';
import {
	variantFor,
	type KinshipGraph,
	type KinVariant,
	type Pair
} from '../../../kinship/kinship';
import type { ExclusionFacts } from '../../../relationships/exclusions';
import type { Viewer } from '../../access/visibility';
import { exclusionFactsFrom } from './exclusions';
import { kinshipFrom, type KinshipRead } from './kinship';
import type { RelationshipTieReads, RelationshipView } from './relationships';
import {
	reviewPersonIn,
	type ProposedLink,
	type SuggestionDismissalRepository
} from './suggestion-review';

// The person page's family cards read the visible kinship graph once, not once per card, through the same pure functions (docs/dev/04 §4.11).

/** The visible graph as the explorer draws it, and the kinship engine's input — one read. */
export interface VisibleFamily {
	graph: GraphModel;
	kinship: KinshipGraph;
}

/** Where the visible family comes from, already scoped to the viewer (docs/dev/03 §3.7). */
export interface VisibleFamilySource {
	loadVisibleGraphWithKinship(viewer: Viewer): Promise<VisibleFamily>;
}

export interface FamilyReadDeps {
	family: VisibleFamilySource;
	ties: RelationshipTieReads;
	dismissals: Pick<SuggestionDismissalRepository, 'listForHousehold'>;
}

/** What the page asked for besides the person: the links just stored, and the open review. */
export interface FamilyRequest {
	proposeFor: readonly Pair[];
	reviewOpen: boolean;
}

export interface FamilyRead {
	graph: GraphModel;
	/** The person's own links, from their side. */
	ties: RelationshipView[];
	/** Far ends of ties keyed by contact id, gendered where on record, so the People card says *his wife* (docs/dev/05 §5.5); no extra query. */
	tieWording: Record<string, KinVariant>;
	kinship: KinshipRead;
	reviewed: ProposedLink[];
	exclusionFacts: ExclusionFacts;
}

export async function readFamilyOf(
	deps: FamilyReadDeps,
	viewer: Viewer,
	subjectId: string,
	request: FamilyRequest
): Promise<FamilyRead> {
	// Only a proposal or the review weighs what the household declined; the rest never asks.
	const needsDismissals = request.proposeFor.length > 0 || request.reviewOpen;
	const [family, ties, dismissals] = await Promise.all([
		deps.family.loadVisibleGraphWithKinship(viewer),
		deps.ties.listForContactVisibleTo(viewer, subjectId),
		needsDismissals ? deps.dismissals.listForHousehold(viewer) : Promise.resolve([])
	]);
	return {
		graph: family.graph,
		ties,
		tieWording: wordingOf(family.kinship, ties),
		kinship: kinshipFrom(family.kinship, dismissals, subjectId, request.proposeFor),
		reviewed: request.reviewOpen
			? reviewPersonIn(family.kinship, dismissals, subjectId, { includeDismissed: true })
			: [],
		exclusionFacts: exclusionFactsFrom(family.kinship, ties, subjectId)
	};
}

/** The far ends of the ties, each with the wording its gender on record asks for. */
function wordingOf(
	kinship: KinshipGraph,
	ties: readonly RelationshipView[]
): Record<string, KinVariant> {
	const people = new Map(kinship.people.map((person) => [person.id, person]));
	const wording: Record<string, KinVariant> = {};
	for (const tie of ties)
		wording[tie.otherContactId] = variantFor(people.get(tie.otherContactId) ?? {});
	return wording;
}
