import type { GraphDataSource, GraphEdge, GraphModel, GraphNode, Neighborhood } from './types';

// The browser's GraphDataSource over the access-scoped snapshot, so exploring needs no further request; incident edges indexed once.
export function inMemoryGraphSource(model: GraphModel): GraphDataSource {
	const nodeById = new Map<string, GraphNode>(model.nodes.map((n) => [n.id, n]));

	const incident = new Map<string, GraphEdge[]>();
	const add = (nodeId: string, edge: GraphEdge) => {
		const list = incident.get(nodeId);
		if (list) list.push(edge);
		else incident.set(nodeId, [edge]);
	};
	for (const edge of model.edges) {
		if (!nodeById.has(edge.source) || !nodeById.has(edge.target)) continue;
		add(edge.source, edge);
		if (edge.target !== edge.source) add(edge.target, edge);
	}

	return {
		async neighborhood(nodeId: string): Promise<Neighborhood | null> {
			const center = nodeById.get(nodeId);
			if (!center) return null;
			const edges = incident.get(nodeId) ?? [];
			const neighborIds = new Set(edges.map((e) => (e.source === nodeId ? e.target : e.source)));
			const nodes = [...neighborIds]
				.map((id) => nodeById.get(id))
				.filter((n): n is GraphNode => n !== undefined);
			return { center, nodes, edges: [...edges] };
		}
	};
}
