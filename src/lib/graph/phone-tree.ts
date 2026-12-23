import { PARENT_CHILD_TYPE_KEY, PARTNER_TYPE_KEYS } from '../relationships/type-keys';
import { rolesTowards, type TreeRole } from './model/tree-roles';
import type { GraphEdge, GraphModel, GraphNode } from './model/types';

// The closest family as a fixed three-row tree for a phone, where the whole map's names are too small to read.

/** The narrowest phone in use, in CSS pixels; the tree is drawn at this size, never scaled down. */
export const TREE_WIDTH = 320;
/** Half of a 44 px disc, the smallest target a thumb hits (docs/dev/05 §5.9). */
export const NODE_RADIUS = 22;
/** Room for one person's 15 px name, four of them across the box. */
export const SLOT_WIDTH = 80;
/** The most slots the box holds. */
export const PER_LINE = TREE_WIDTH / SLOT_WIDTH;
/** A 44 px disc, a name line, a role line and air. */
export const LINE_HEIGHT = 104;
/** The longest name a slot holds, its ellipsis included. */
export const NAME_CHARS = 9;

const FIRST_LINE_Y = 40;
/** What the last line needs under its centre for the disc and both text lines. */
const BELOW_LAST_LINE = 64;

export type TreeRow = 'parents' | 'own' | 'children';

export interface TreeNode {
	id: string;
	row: TreeRow;
	/** The centre of the disc in a box {@link TREE_WIDTH} wide. */
	x: number;
	y: number;
	name: string;
	fullName: string;
	/** Null for the centre, and for somebody no line of their own ties to it. */
	role: TreeRole | null;
	centre: boolean;
	avatarPhotoId: string | null;
	deceased: boolean;
}

export interface TreeLink {
	from: string;
	to: string;
	kind: 'parent' | 'partner';
	former: boolean;
}

export interface PhoneTree {
	width: typeof TREE_WIDTH;
	height: number;
	nodes: TreeNode[];
	links: TreeLink[];
	outside: { id: string; fullName: string; role: TreeRole | null }[];
}

const byName = (a: GraphNode, b: GraphNode) =>
	a.label.localeCompare(b.label) || a.id.localeCompare(b.id);

/** By name, then the dated among themselves by birth year: a pairwise "year, else name" rule can run in circles. */
function inOrder(people: GraphNode[]): GraphNode[] {
	const named = [...people].sort(byName);
	const dated = named.filter((p) => p.born !== undefined);
	dated.sort((a, b) => (a.born ?? 0) - (b.born ?? 0));
	let next = 0;
	return named.map((p) => (p.born === undefined ? p : (dated[next++] ?? p)));
}

const joins = (edge: GraphEdge, a: string, b: string) =>
	(edge.source === a && edge.target === b) || (edge.source === b && edge.target === a);

const isPartnership = (edge: GraphEdge) => PARTNER_TYPE_KEYS.includes(edge.typeKey ?? '');

/** Former only when every line between the two is. */
const allFormer = (lines: GraphEdge[]) => lines.every((line) => line.former === true);

/** The own row's lines; the first keeps the centre and the current partner, then the siblings nearest them. */
function ownLines(
	siblings: GraphNode[],
	centre: GraphNode,
	partners: GraphNode[],
	current: GraphNode | undefined
): GraphNode[][] {
	const everybody = [...siblings, centre, ...partners];
	const kept = current ? [centre, current] : [centre];
	const others = [...[...siblings].reverse(), ...partners.filter((p) => p !== current)];
	const first = new Set([...kept, ...others.slice(0, PER_LINE - kept.length)]);
	return [
		everybody.filter((p) => first.has(p)),
		...chunked(everybody.filter((p) => !first.has(p)))
	];
}

function chunked<T>(items: T[]): T[][] {
	const lines: T[][] = [];
	for (let at = 0; at < items.length; at += PER_LINE) lines.push(items.slice(at, at + PER_LINE));
	return lines;
}

function shortened(name: string): string {
	const letters = Array.from(name);
	if (letters.length <= NAME_CHARS) return name;
	const cut = letters.slice(0, NAME_CHARS - 1).join('');
	return `${cut.trimEnd()}…`;
}

/** The centre's parents, partners, siblings and children placed for a phone, everybody else tied to them listed. */
export function phoneTree(graph: GraphModel, centreId: string): PhoneTree | null {
	const people = new Map(graph.nodes.filter((n) => n.kind === 'person').map((n) => [n.id, n]));
	const centre = people.get(centreId);
	if (!centre) return null;

	const stored = graph.edges.filter((e) => e.kind === 'relationship');
	const parentLines = stored.filter((e) => e.typeKey === PARENT_CHILD_TYPE_KEY);
	const roles = rolesTowards(graph, centreId);
	const withRole = (...terms: TreeRole['term'][]) =>
		[...roles].filter(([, role]) => terms.includes(role.term)).map(([id]) => id);
	const parentsOf = (id: string) => parentLines.filter((e) => e.target === id).map((e) => e.source);
	const childrenOf = (id: string) =>
		parentLines.filter((e) => e.source === id).map((e) => e.target);

	// Each person stands once: whoever is taken first keeps the place.
	const placed = new Set([centreId]);
	const take = (ids: string[]) => {
		const taken: GraphNode[] = [];
		for (const id of ids) {
			const found = people.get(id);
			if (!found || placed.has(id)) continue;
			placed.add(id);
			taken.push(found);
		}
		return inOrder(taken);
	};

	const parents = take([...parentsOf(centreId), ...withRole('parent')]);
	const children = take([...childrenOf(centreId), ...withRole('child')]);

	const centreTies = stored.filter((e) => e.source === centreId || e.target === centreId);
	const otherEnd = (e: GraphEdge) => (e.source === centreId ? e.target : e.source);
	const partnerships = (id: string) =>
		stored.filter((e) => isPartnership(e) && joins(e, centreId, id));
	const partnerIds = centreTies.filter(isPartnership).map(otherEnd);
	const current = take(partnerIds.filter((id) => !allFormer(partnerships(id))));
	const partners = [...current, ...take(partnerIds)];
	const [firstCurrent] = current;

	const siblings = take([
		...parents.flatMap((p) => childrenOf(p.id)),
		...withRole('sibling', 'half-sibling')
	]);
	const inLaws = firstCurrent ? take(parentsOf(firstCurrent.id)) : [];

	const rows: [TreeRow, GraphNode[][]][] = [
		['parents', chunked([...parents, ...inLaws])],
		['own', ownLines(siblings, centre, partners, firstCurrent)],
		['children', chunked(children)]
	];
	const lines = rows.flatMap(([row, rowLines]) => rowLines.map((line) => ({ row, line })));
	const nodes = lines.flatMap(({ row, line }, index) =>
		line.map((p, slot): TreeNode => ({
			id: p.id,
			row,
			x: TREE_WIDTH / 2 + (slot - (line.length - 1) / 2) * SLOT_WIDTH,
			y: FIRST_LINE_Y + index * LINE_HEIGHT,
			name: shortened(p.shortName ?? p.label),
			fullName: p.label,
			role: p.id === centreId ? null : (roles.get(p.id) ?? null),
			centre: p.id === centreId,
			avatarPhotoId: p.avatarPhotoId ?? null,
			deceased: p.deceased === true
		}))
	);

	const order = new Map(nodes.map((n, index) => [n.id, index]));
	const links = new Map<string, TreeLink>();
	const link = (kind: TreeLink['kind'], from: string, to: string, between: GraphEdge[]) => {
		if (between.length === 0) return;
		links.set(JSON.stringify([kind, from, to]), { from, to, kind, former: allFormer(between) });
	};
	for (const parentNode of nodes) {
		for (const child of nodes) {
			const between = parentLines.filter(
				(e) => e.source === parentNode.id && e.target === child.id
			);
			link('parent', parentNode.id, child.id, between);
		}
	}
	for (const partnerNode of partners) {
		link('partner', centreId, partnerNode.id, partnerships(partnerNode.id));
	}
	// Two parents of one person: the centre's, the partner's, and whoever shares a child in the tree.
	const parentSets = [parents, inLaws].map((set) => set.map((p) => p.id));
	for (const child of nodes) {
		parentSets.push(parentsOf(child.id).filter((id) => order.has(id)));
	}
	for (const set of parentSets) {
		const ids = [...set].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
		ids.forEach((a, index) => {
			for (const b of ids.slice(index + 1)) {
				// The centre's own partnerships are linked above, from the centre.
				if (a === centreId || b === centreId) continue;
				const romantic = stored.filter(
					(e) => (e.category === 'romantic' || isPartnership(e)) && joins(e, a, b)
				);
				link('partner', a, b, romantic);
			}
		});
	}

	const outside = [...new Set([...roles.keys(), ...centreTies.map(otherEnd)])]
		.flatMap((id) => {
			const found = people.get(id);
			return found && !order.has(id) ? [found] : [];
		})
		.sort(byName)
		.map((p) => ({ id: p.id, fullName: p.label, role: roles.get(p.id) ?? null }));

	return {
		width: TREE_WIDTH,
		height: FIRST_LINE_Y + (lines.length - 1) * LINE_HEIGHT + BELOW_LAST_LINE,
		nodes,
		links: [...links.values()],
		outside
	};
}
