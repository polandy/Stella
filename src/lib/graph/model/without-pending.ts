import type { GraphModel } from './types';

// The map minus removals held in the undo window, so it agrees with the list that already hides them (docs/dev/02 §2.23).
export function withoutRelationships(
	model: GraphModel,
	removed: ReadonlySet<string>,
	/** The person the map is centred on; they stay even when nothing is left around them. */
	centerId: string
): GraphModel {
	if (removed.size === 0) return model;

	const edges = model.edges.filter(
		(edge) => !(edge.kind === 'relationship' && removed.has(edge.id))
	);
	const connected = new Set(edges.flatMap((edge) => [edge.source, edge.target]));
	const nodes = model.nodes.filter((node) => node.id === centerId || connected.has(node.id));

	return { nodes, edges };
}
