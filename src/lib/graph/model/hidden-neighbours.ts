import { applyFilters } from './graph-model';
import type { GraphFilters, GraphModel } from './types';

// The "+N" on a node that can still grow (docs/dev/05 §5.8), counted over the snapshot already held.

export interface HiddenNeighbourOptions {
	/** A neighbour reached only by a line the filters hide would not appear on expand, so it is not counted. */
	filters?: GraphFilters;
	/** Whether the map may expand a node at all — the embedded map stops at its last ring. */
	expandable?: (nodeId: string) => boolean;
}

/** Per shown node, the distinct neighbours `graph` links it to that `shown` lacks; absent means nothing more. */
export function hiddenNeighbourCounts(
	graph: GraphModel,
	shown: GraphModel,
	options: HiddenNeighbourOptions = {}
): Map<string, number> {
	const reachable = options.filters
		? applyFilters(graph, { ...options.filters, dropOrphans: false })
		: graph;
	const inGraph = new Set(graph.nodes.map((n) => n.id));
	const onMap = new Set(shown.nodes.map((n) => n.id));
	const expandable = options.expandable ?? (() => true);

	const hidden = new Map<string, Set<string>>();
	const note = (from: string, to: string) => {
		if (!onMap.has(from) || onMap.has(to) || !inGraph.has(to)) return;
		const set = hidden.get(from);
		if (set) set.add(to);
		else hidden.set(from, new Set([to]));
	};
	for (const edge of reachable.edges) {
		if (edge.source === edge.target) continue;
		note(edge.source, edge.target);
		note(edge.target, edge.source);
	}

	const counts = new Map<string, number>();
	for (const [id, neighbours] of hidden) {
		if (expandable(id)) counts.set(id, neighbours.size);
	}
	return counts;
}
