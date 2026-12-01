import type { RoleGrouping } from './role-groups';
import type { GraphModel } from './types';

/** The node and edge ids the canvas shows; the rest of what it holds is hidden, not removed. */
export interface ShownIds {
	nodes: Set<string>;
	edges: Set<string>;
}

/** The filtered map, less derived lines `implied` by a drawn chain, plus grouping's frames and bundles (docs/dev/05 §5.8). */
export function shownOnCanvas(
	drawnVisible: GraphModel,
	implied: ReadonlySet<string>,
	grouping: RoleGrouping | null
): ShownIds {
	return {
		nodes: new Set([
			...drawnVisible.nodes.map((n) => n.id),
			...(grouping?.groups.map((g) => g.id) ?? [])
		]),
		edges: new Set([
			...drawnVisible.edges.filter((e) => !implied.has(e.id)).map((e) => e.id),
			...(grouping?.bundles.map((b) => b.id) ?? [])
		])
	};
}
