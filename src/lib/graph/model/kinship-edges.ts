import { deriveKinshipForAll, type KinshipGraph, type KinTerm } from '../../kinship/kinship';
import type { GraphEdge } from './types';

// Inferred kinship as one edge per pair; the caller passes a visibility-scoped graph, so no line reveals a hidden person (docs/dev/02 §2.7).

/** Terms that read the same from both ends — those lines carry no direction. */
const SYMMETRIC_TERMS: ReadonlySet<KinTerm> = new Set<KinTerm>([
	'sibling',
	'half-sibling',
	'cousin',
	'step-sibling',
	'foster-sibling',
	'sibling-in-law'
]);

/** Namespace for the edge ids, so a derived line can never collide with a stored one. */
const KINSHIP_EDGE_PREFIX = 'kin';

/** Sorted, so the id of a pair is the same whichever side was asked first. */
const edgeId = (x: string, y: string) =>
	x < y ? `${KINSHIP_EDGE_PREFIX}:${x}:${y}` : `${KINSHIP_EDGE_PREFIX}:${y}:${x}`;

/** Every implied kinship as an edge from the relative to the subject, so `label` names the source's role; hand-linked pairs never appear. */
export function deriveKinshipEdges(graph: KinshipGraph): GraphEdge[] {
	const edges = new Map<string, GraphEdge>();

	for (const [subjectId, relatives] of deriveKinshipForAll(graph)) {
		for (const kin of relatives) {
			const id = edgeId(subjectId, kin.personId);
			if (edges.has(id)) continue; // the mirrored view of a pair already drawn
			edges.set(id, {
				id,
				source: kin.personId,
				target: subjectId,
				kind: 'kinship',
				kin: { term: kin.term, variant: kin.variant, via: kin.viaIds },
				derived: true,
				directed: !SYMMETRIC_TERMS.has(kin.term)
			});
		}
	}

	return [...edges.values()];
}
