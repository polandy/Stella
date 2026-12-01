import { PARENT_CHILD_TYPE_KEY, PARTNER_TYPE_KEYS } from '../../relationships/type-keys';
import { familiesOf, isFamilyLink } from './generations';
import { isLooseLine } from './loose-relatives';
import type { GraphEdge, GraphModel } from './types';

// Family lines whose chain of parent lines and partner bars is on the map are left off; ones along a row and non-family ties show only while an end is selected (docs/dev/05 §5.8).

/** The longest chain a family term names: a cousin is up two parents and down two. */
const MAX_CHAIN_LINKS = 4;

const isTreeLine = (edge: GraphEdge) =>
	edge.kind === 'relationship' &&
	edge.typeKey !== undefined &&
	(edge.typeKey === PARENT_CHILD_TYPE_KEY || PARTNER_TYPE_KEYS.includes(edge.typeKey));

/** The ids of the lines the tree of `model` does not draw, `selectedId`'s shelf lines aside. */
export function hiddenInTree(
	model: GraphModel,
	selectedId: string | null,
	onPath: ReadonlySet<string> = new Set()
): Set<string> {
	const members = new Set(familiesOf(model).flatMap((family) => [...family.keys()]));

	const neighbours = new Map<string, string[]>();
	for (const edge of model.edges) {
		if (!isTreeLine(edge)) continue;
		neighbours.set(edge.source, [...(neighbours.get(edge.source) ?? []), edge.target]);
		neighbours.set(edge.target, [...(neighbours.get(edge.target) ?? []), edge.source]);
	}
	const joined = (from: string, to: string): boolean => {
		const reached = new Set([from]);
		let frontier = [from];
		for (let step = 0; step < MAX_CHAIN_LINKS && frontier.length > 0; step++) {
			const next: string[] = [];
			for (const id of frontier) {
				for (const neighbour of neighbours.get(id) ?? []) {
					if (neighbour === to) return true;
					if (reached.has(neighbour)) continue;
					reached.add(neighbour);
					next.push(neighbour);
				}
			}
			frontier = next;
		}
		return false;
	};

	const hidden = new Set<string>();
	for (const edge of model.edges) {
		if (onPath.has(edge.id) || isTreeLine(edge)) continue;
		const inFamily = members.has(edge.source) && members.has(edge.target);
		if (inFamily && isFamilyLink(edge)) {
			const asked = edge.source === selectedId || edge.target === selectedId;
			if (joined(edge.source, edge.target) || (isLooseLine(edge) && !asked)) hidden.add(edge.id);
			continue;
		}
		if (edge.source !== selectedId && edge.target !== selectedId) hidden.add(edge.id);
	}
	return hidden;
}
