import type { GraphEdge, GraphModel, GraphNode } from './model/types';
import { phoneTree } from './phone-tree';

// Hand-made graphs and readings of a tree, shared by the phone tree's two test files.

export const person = (id: string, over: Partial<GraphNode> = {}): GraphNode => ({
	id,
	kind: 'person',
	label: id,
	...over
});

export const line = (
	source: string,
	target: string,
	typeKey: string,
	over: Partial<GraphEdge> = {}
): GraphEdge => ({
	id: `${typeKey}:${source}:${target}`,
	source,
	target,
	kind: 'relationship',
	category: typeKey === 'partner' || typeKey === 'spouse' ? 'romantic' : 'family',
	typeKey,
	...over
});

export const parent = (from: string, to: string) => line(from, to, 'parent_child');
export const partner = (a: string, b: string, over: Partial<GraphEdge> = {}) =>
	line(a, b, 'partner', over);

/** A graph of everybody its lines name, plus whoever is given on their own. */
export function graph(edges: GraphEdge[], people: GraphNode[] = []): GraphModel {
	const known = new Map(people.map((n) => [n.id, n]));
	for (const id of edges.flatMap((e) => [e.source, e.target])) {
		if (!known.has(id)) known.set(id, person(id));
	}
	return { nodes: [...known.values()], edges };
}

export const treeOf = (model: GraphModel, centreId = 'me') => {
	const tree = phoneTree(model, centreId);
	if (!tree) throw new Error(`no tree for ${centreId}`);
	return tree;
};

/** Each line of the tree, top to bottom, as the ids from left to right. */
export const linesOf = (tree: ReturnType<typeof treeOf>) =>
	[...new Set(tree.nodes.map((n) => n.y))]
		.sort((a, b) => a - b)
		.map((y) =>
			tree.nodes
				.filter((n) => n.y === y)
				.sort((a, b) => a.x - b.x)
				.map((n) => n.id)
		);

export const rowOf = (tree: ReturnType<typeof treeOf>, row: 'parents' | 'own' | 'children') =>
	tree.nodes.filter((n) => n.row === row).map((n) => n.id);

export const linksOf = (tree: ReturnType<typeof treeOf>) =>
	tree.links.map((l) => `${l.kind} ${l.from} ${l.to}${l.former ? ' former' : ''}`).sort();
