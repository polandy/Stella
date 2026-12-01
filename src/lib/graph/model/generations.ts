import type { KinTerm } from '../../kinship/kinship';
import {
	AUNT_UNCLE_TYPE_KEY,
	COUSIN_TYPE_KEY,
	GRANDPARENT_GRANDCHILD_TYPE_KEY,
	GREAT_GRANDPARENT_TYPE_KEY,
	HALF_SIBLING_TYPE_KEY,
	PARENT_CHILD_TYPE_KEY,
	PARENT_IN_LAW_TYPE_KEY,
	PARTNER_TYPE_KEYS,
	SIBLING_IN_LAW_TYPE_KEY,
	SIBLING_TYPE_KEY
} from '../../relationships/type-keys';
import type { GraphEdge, GraphModel } from './types';

// Each person's generation, the tree's rows (docs/dev/05 §5.8); entered links decide first, kinship places only who they cannot reach.

/** How many generations below the edge's source its target stands, per stored type. */
const STORED_OFFSET: Readonly<Record<string, number>> = {
	[PARENT_CHILD_TYPE_KEY]: 1,
	[GRANDPARENT_GRANDCHILD_TYPE_KEY]: 2,
	[GREAT_GRANDPARENT_TYPE_KEY]: 3,
	[AUNT_UNCLE_TYPE_KEY]: 1,
	[PARENT_IN_LAW_TYPE_KEY]: 1,
	[SIBLING_TYPE_KEY]: 0,
	[HALF_SIBLING_TYPE_KEY]: 0,
	[COUSIN_TYPE_KEY]: 0,
	[SIBLING_IN_LAW_TYPE_KEY]: 0,
	...Object.fromEntries(PARTNER_TYPE_KEYS.map((key) => [key, 0]))
};

/** Generations below the source per derived term; a kinship edge runs from the relative, so a grandparent source stands two above. */
const KIN_OFFSET: Readonly<Record<KinTerm, number>> = {
	sibling: 0,
	'half-sibling': 0,
	grandparent: 2,
	grandchild: -2,
	'aunt-uncle': 1,
	'niece-nephew': -1,
	'great-grandparent': 3,
	'great-grandchild': -3,
	cousin: 0,
	'step-parent': 1,
	'step-child': -1,
	'step-sibling': 0,
	'foster-sibling': 0,
	'parent-in-law': 1,
	'child-in-law': -1,
	'sibling-in-law': 0
};

const ENTERED = 0;
const WORKED_OUT = 1;

interface Constraint {
	from: string;
	to: string;
	/** Generation of `to` minus generation of `from`. */
	offset: number;
	priority: number;
}

function constraintOf(edge: GraphEdge): Constraint | null {
	if (edge.kind === 'relationship' && edge.typeKey !== undefined) {
		const offset = STORED_OFFSET[edge.typeKey];
		return offset === undefined
			? null
			: { from: edge.source, to: edge.target, offset, priority: ENTERED };
	}
	if (edge.kind === 'kinship' && edge.kin) {
		return {
			from: edge.source,
			to: edge.target,
			offset: KIN_OFFSET[edge.kin.term],
			priority: WORKED_OUT
		};
	}
	return null;
}

export function isFamilyLink(edge: GraphEdge): boolean {
	return constraintOf(edge) !== null;
}

/** Whether a family line ties two people of one generation: a sibling, a cousin, an in-law. */
export function isSameGenerationLink(edge: GraphEdge): boolean {
	return constraintOf(edge)?.offset === 0;
}

/** The entered parent and partner links of `snapshot` among people on the map, so the tree is not a star around one person. */
export function familyLinksAmong(snapshot: GraphModel, onMap: ReadonlySet<string>): GraphEdge[] {
	return snapshot.edges.filter(
		(e) =>
			e.kind === 'relationship' &&
			e.typeKey !== undefined &&
			(e.typeKey === PARENT_CHILD_TYPE_KEY || PARTNER_TYPE_KEYS.includes(e.typeKey)) &&
			onMap.has(e.source) &&
			onMap.has(e.target)
	);
}

/** Each family's generations, 0 at the top; contradicting links: the first reached wins, entered before worked out. */
export function familiesOf(model: GraphModel): Map<string, number>[] {
	const present = new Set(model.nodes.map((n) => n.id));
	const constraints = model.edges
		.map(constraintOf)
		.filter((c): c is Constraint => c !== null && present.has(c.from) && present.has(c.to));

	const byNode = new Map<string, Constraint[]>();
	for (const c of constraints) {
		for (const id of [c.from, c.to]) {
			const list = byNode.get(id);
			if (list) list.push(c);
			else byNode.set(id, [c]);
		}
	}

	const placed = new Set<string>();
	const families: Map<string, number>[] = [];
	for (const seed of model.nodes) {
		if (placed.has(seed.id) || !byNode.has(seed.id)) continue;

		const family = new Map<string, number>([[seed.id, 0]]);
		for (;;) {
			let best: { id: string; generation: number; priority: number } | null = null;
			for (const [id, own] of family) {
				for (const c of byNode.get(id)!) {
					const [other, generation] =
						c.from === id ? [c.to, own + c.offset] : [c.from, own - c.offset];
					if (family.has(other)) continue;
					if (!best || c.priority < best.priority) {
						best = { id: other, generation, priority: c.priority };
					}
				}
			}
			if (!best) break;
			family.set(best.id, best.generation);
		}

		const top = Math.min(...family.values());
		for (const [id, generation] of family) family.set(id, generation - top);
		for (const id of family.keys()) placed.add(id);
		families.push(family);
	}
	return families;
}

export function generationsOf(model: GraphModel): Map<string, number> {
	return new Map(familiesOf(model).flatMap((family) => [...family]));
}
