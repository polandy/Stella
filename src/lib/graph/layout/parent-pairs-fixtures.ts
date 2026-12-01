import type { ParentKind } from '../../relationships/parent-kinds';
import type { GraphEdge, GraphModel, GraphNode } from '../model/types';

const person = (id: string): GraphNode => ({ id, kind: 'person', label: id });
const stored = (source: string, target: string, typeKey: string): GraphEdge => ({
	id: `${source}-${typeKey}-${target}`,
	source,
	target,
	kind: 'relationship',
	category: 'family',
	typeKey
});
export const parentOf = (
	parent: string,
	child: string,
	kind?: Exclude<ParentKind, 'biological'>
) => ({
	...stored(parent, child, 'parent_child'),
	...(kind ? { parentKind: kind } : {})
});

/** Lena with four parent pairs: biological (apart), step-father, adoptive with their son, a former foster mother with hers. */
export const lenaParentPairs: GraphModel = {
	nodes: ['ruth', 'ben', 'karl', 'lena', 'eva', 'tom', 'noah', 'mara', 'jonas'].map(person),
	edges: [
		{ ...stored('mara', 'tom', 'spouse'), former: true },
		stored('mara', 'karl', 'spouse'),
		stored('jonas', 'eva', 'spouse'),
		parentOf('mara', 'lena'),
		parentOf('tom', 'lena'),
		parentOf('karl', 'lena', 'step'),
		parentOf('jonas', 'lena', 'adoptive'),
		parentOf('eva', 'lena', 'adoptive'),
		{ ...parentOf('ruth', 'lena', 'foster'), former: true },
		parentOf('jonas', 'noah'),
		parentOf('eva', 'noah'),
		parentOf('ruth', 'ben')
	]
};
