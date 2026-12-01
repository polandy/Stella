import type { GraphModel } from './types';

// Hop distance from the centre, so the map on a person's page stops instead of walking into the whole household (docs/dev/02 §2.7).

/** Hop distance from `centerId` for every node it reaches; unreachable nodes are absent. */
export function ringsFrom(model: GraphModel, centerId: string): Map<string, number> {
	const rings = new Map<string, number>();
	if (!model.nodes.some((node) => node.id === centerId)) return rings;

	const neighbours = new Map<string, string[]>();
	const link = (from: string, to: string) => {
		const list = neighbours.get(from);
		if (list) list.push(to);
		else neighbours.set(from, [to]);
	};
	for (const edge of model.edges) {
		link(edge.source, edge.target);
		if (edge.source !== edge.target) link(edge.target, edge.source);
	}

	rings.set(centerId, 0);
	let frontier = [centerId];
	for (let ring = 1; frontier.length > 0; ring++) {
		const next: string[] = [];
		for (const id of frontier) {
			for (const neighbour of neighbours.get(id) ?? []) {
				if (rings.has(neighbour)) continue;
				rings.set(neighbour, ring);
				next.push(neighbour);
			}
		}
		frontier = next;
	}
	return rings;
}

/** Whether expanding stays within `maxRings`: not on the last ring, never for a node the centre cannot reach. */
export function canExpand(
	rings: ReadonlyMap<string, number>,
	nodeId: string,
	maxRings: number
): boolean {
	const ring = rings.get(nodeId);
	return ring !== undefined && ring < maxRings;
}

/** Whether expanding `nodeId` would add a link of it in `graph` the map does not draw yet, so *Expand* never does nothing. */
export function hasMoreAround(graph: GraphModel, shown: GraphModel, nodeId: string): boolean {
	const inGraph = new Set(graph.nodes.map((node) => node.id));
	const drawn = new Set(shown.edges.map((edge) => edge.id));
	return graph.edges.some(
		(edge) =>
			(edge.source === nodeId || edge.target === nodeId) &&
			inGraph.has(edge.source) &&
			inGraph.has(edge.target) &&
			!drawn.has(edge.id)
	);
}

/** Whether `nodeId` is linked to anybody in `graph` — a map of somebody alone has nothing to draw. */
export function hasLinks(graph: GraphModel, nodeId: string): boolean {
	return hasMoreAround(graph, { nodes: [], edges: [] }, nodeId);
}
