import { applyFilters } from './graph-model';
import type { GraphFilters, GraphModel } from './types';

/** Whether expanding `nodeId` under `filters` adds a person, circle or undrawn line between shown people (docs/dev/02 §2.7). */
export function expandWouldAdd(
	graph: GraphModel,
	shown: GraphModel,
	nodeId: string,
	filters: GraphFilters = {}
): boolean {
	const reachable = applyFilters(graph, { ...filters, dropOrphans: false });
	const inGraph = new Set(graph.nodes.map((node) => node.id));
	const drawn = new Set(shown.edges.map((edge) => edge.id));
	return reachable.edges.some(
		(edge) =>
			edge.source !== edge.target &&
			(edge.source === nodeId || edge.target === nodeId) &&
			inGraph.has(edge.source) &&
			inGraph.has(edge.target) &&
			!drawn.has(edge.id)
	);
}
