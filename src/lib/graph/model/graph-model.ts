import type { GraphEdge, GraphFilters, GraphModel, GraphNode } from './types';

// Pure value operations over GraphModel; inputs are never mutated, so the renderer treats models as immutable snapshots.

export function emptyModel(): GraphModel {
	return { nodes: [], edges: [] };
}

export function mergeModels(a: GraphModel, b: GraphModel): GraphModel {
	const nodes = dedupeById([...a.nodes, ...b.nodes]);
	const edges = dedupeById([...a.edges, ...b.edges]);
	return { nodes, edges };
}

function dedupeById<T extends { id: string }>(items: T[]): T[] {
	const seen = new Set<string>();
	const out: T[] = [];
	for (const item of items) {
		if (seen.has(item.id)) continue;
		seen.add(item.id);
		out.push(item);
	}
	return out;
}

/** Without derived links, so a connection path answers with the chain, not the "Cousin" label naming it; nodes are kept. */
export function withoutDerivedLinks(model: GraphModel): GraphModel {
	return { nodes: [...model.nodes], edges: model.edges.filter((e) => !e.derived) };
}

function adjacency(edges: GraphEdge[]): Map<string, Set<string>> {
	const adj = new Map<string, Set<string>>();
	const link = (from: string, to: string) => {
		(adj.get(from) ?? adj.set(from, new Set()).get(from)!).add(to);
	};
	for (const e of edges) {
		link(e.source, e.target);
		link(e.target, e.source);
	}
	return adj;
}

export function neighborsOf(model: GraphModel, nodeId: string): Set<string> {
	return adjacency(model.edges).get(nodeId) ?? new Set();
}

export function reachableFrom(model: GraphModel, startId: string): Set<string> {
	const adj = adjacency(model.edges);
	const seen = new Set<string>([startId]);
	const queue = [startId];
	while (queue.length) {
		const cur = queue.shift()!;
		for (const nb of adj.get(cur) ?? []) {
			if (!seen.has(nb)) {
				seen.add(nb);
				queue.push(nb);
			}
		}
	}
	return seen;
}

/** Filters by edge kind and category, then prunes orphans: by reachability from `keepNodeId` when given, else edgeless nodes only. */
export function applyFilters(model: GraphModel, filters: GraphFilters): GraphModel {
	const kinds = filters.edgeKinds ? new Set(filters.edgeKinds) : null;
	const categories = filters.categories ? new Set(filters.categories) : null;

	const edges = model.edges.filter((e) => {
		if (kinds && !kinds.has(e.kind)) return false;
		if (filters.hideFormer && e.former) return false;
		if (categories && e.kind === 'relationship') {
			return e.category !== undefined && categories.has(e.category);
		}
		return true;
	});

	const dropOrphans = filters.dropOrphans ?? true;
	let nodes: GraphNode[] = model.nodes;
	if (dropOrphans) {
		if (filters.keepNodeId !== undefined) {
			const keep = reachableFrom({ nodes: model.nodes, edges }, filters.keepNodeId);
			nodes = model.nodes.filter((n) => keep.has(n.id));
		} else {
			const connected = new Set<string>();
			for (const e of edges) {
				connected.add(e.source);
				connected.add(e.target);
			}
			nodes = model.nodes.filter((n) => connected.has(n.id));
		}
	}

	const surviving = new Set(nodes.map((n) => n.id));
	const finalEdges = edges.filter((e) => surviving.has(e.source) && surviving.has(e.target));
	return { nodes, edges: finalEdges };
}
