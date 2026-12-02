import {
	deriveKinship,
	type DerivedKin,
	type KinshipGraph,
	type Pair
} from '../../../kinship/kinship';
import { evaluateAll } from '../../../suggestions/engine';
import type { Dismissal } from '../../../suggestions/claims';
import type { PrimaryLink, Trigger } from '../../../suggestions/types';
import { buildView } from '../../../suggestions/view';
import type { Viewer } from '../../access/visibility';
import { nameProposals, type ProposedLink, type SuggestionReviewSource } from './suggestion-review';

/** Derived relatives of `subjectId` and the links following from those just stored (docs/dev/02 §2.4.1); visibility is settled by the read model. */
export interface KinshipRead {
	derived: DerivedKin[];
	proposals: ProposedLink[];
}

export async function readKinship(
	deps: SuggestionReviewSource,
	viewer: Viewer,
	subjectId: string,
	proposeFor: readonly Pair[] = []
): Promise<KinshipRead> {
	const [graph, dismissals] = await Promise.all([
		deps.kinship.loadKinshipGraphVisibleTo(viewer),
		deps.dismissals.listForHousehold(viewer)
	]);
	return kinshipFrom(graph, dismissals, subjectId, proposeFor);
}

/** `readKinship` over a graph and dismissals already read (`[]` when `proposeFor` names no link); pairs read as entered on `subjectId`'s page, so L3 stays quiet. */
export function kinshipFrom(
	graph: KinshipGraph,
	dismissals: readonly Dismissal[],
	subjectId: string,
	proposeFor: readonly Pair[] = []
): KinshipRead {
	const derived = deriveKinship(graph, subjectId);
	const triggers = proposeFor.flatMap((pair): Trigger[] => {
		const link = primaryLinkBetween(graph, pair.a, pair.b);
		return link ? [{ kind: 'link-stored', link, enteredFrom: subjectId }] : [];
	});
	if (triggers.length === 0) return { derived, proposals: [] };

	// A claim declined once is not offered again (§6.4), not even in the instant after the write.
	const view = buildView(graph, dismissals);
	const proposals = nameProposals(evaluateAll(triggers, view), view.nameOf);
	return { derived, proposals };
}

/** The primary link between two people, or null; read back from the graph rather than trusted, so a hand-written URL can only name a link that exists and is visible. */
function primaryLinkBetween(graph: KinshipGraph, a: string, b: string): PrimaryLink | null {
	const joins = (x: string, y: string) => (x === a && y === b) || (x === b && y === a);
	for (const edge of graph.parentEdges) {
		if (joins(edge.parentId, edge.childId)) {
			return { kind: 'parent', fromId: edge.parentId, toId: edge.childId };
		}
	}
	for (const edge of graph.siblingEdges) {
		if (joins(edge.a, edge.b)) return { kind: 'sibling', fromId: edge.a, toId: edge.b };
	}
	for (const edge of graph.partnerEdges) {
		if (joins(edge.a, edge.b)) return { kind: 'partner', fromId: edge.a, toId: edge.b };
	}
	return null;
}
