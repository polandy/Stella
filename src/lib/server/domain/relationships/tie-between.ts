import { deriveKinship } from '../../../kinship/kinship';
import type { Viewer } from '../../access/visibility';
import type { KinshipGraphReads } from './suggestion-review';

/** The first of `others` with no tie to `personId` that the viewer may see — a stored link of any kind, ended ones too, or one Stella works out (docs/dev/02 §2.4.1); null when all have one. */
export async function firstWithoutTie(
	kinship: KinshipGraphReads,
	viewer: Viewer,
	personId: string,
	others: readonly string[]
): Promise<string | null> {
	if (others.length === 0) return null;
	const graph = await kinship.loadKinshipGraphVisibleTo(viewer);
	const tied = new Set(deriveKinship(graph, personId).map((kin) => kin.personId));
	for (const { a, b } of graph.storedPairs) {
		if (a === personId) tied.add(b);
		if (b === personId) tied.add(a);
	}
	return others.find((other) => !tied.has(other)) ?? null;
}
