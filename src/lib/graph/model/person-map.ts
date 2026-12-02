import { buildEgoNetwork } from './ego-network';
import { inMemoryGraphSource } from './in-memory-source';
import type { GraphModel } from './types';

// A profile ships two hops around its person, so its map cannot be walked into the whole household (docs/dev/05 §5.5).

/** How far the map on a person's page reaches, in hops from that person. */
export const PERSON_MAP_RINGS = 2;

/** The person's slice of an access-scoped snapshot; an unknown or invisible centre yields an empty model. */
export function personMap(graph: GraphModel, centerId: string): Promise<GraphModel> {
	return buildEgoNetwork(inMemoryGraphSource(graph), centerId, PERSON_MAP_RINGS);
}

/** People joined to `centerId` by former links alone, drawn dashed (docs/dev/05 §5.8). */
export function formerOnlyNeighbours(graph: GraphModel, centerId: string): Set<string> {
	const former = new Set<string>();
	const current = new Set<string>();
	for (const e of graph.edges) {
		if (e.kind !== 'relationship') continue;
		const other = e.source === centerId ? e.target : e.target === centerId ? e.source : null;
		if (other) (e.former ? former : current).add(other);
	}
	return new Set([...former].filter((id) => !current.has(id)));
}
