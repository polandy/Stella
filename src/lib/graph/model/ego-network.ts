import { emptyModel, mergeModels } from './graph-model';
import type { GraphDataSource, GraphEdge, GraphModel, Neighborhood } from './types';

// Grows a GraphModel hop by hop; the port applies visibility scoping, so only what the viewer may see enters (docs/dev/04 §4.11).

function absorb(model: GraphModel, hood: Neighborhood): GraphModel {
	return mergeModels(model, { nodes: [hood.center, ...hood.nodes], edges: hood.edges });
}

/** The network around `centerId` out to `depth` hops; the last hop's onward edges wait for {@link expandNode}. */
export async function buildEgoNetwork(
	source: GraphDataSource,
	centerId: string,
	depth = 1
): Promise<GraphModel> {
	const center = await source.neighborhood(centerId);
	if (!center) return emptyModel();
	if (depth < 1) {
		return { nodes: [center.center], edges: [] };
	}

	let model = emptyModel();
	const visited = new Set<string>();
	let frontier = [centerId];

	for (let level = 0; level < depth && frontier.length > 0; level++) {
		const next: string[] = [];
		for (const id of frontier) {
			if (visited.has(id)) continue;
			visited.add(id);
			const hood = id === centerId ? center : await source.neighborhood(id);
			if (!hood) continue;
			model = absorb(model, hood);
			for (const n of hood.nodes) {
				if (!visited.has(n.id)) next.push(n.id);
			}
		}
		frontier = next;
	}
	return model;
}

/** A circle member's role; `null` stands for a member who has none. */
export type CircleRole = string | null;

/** One role a circle's members carry, and how many of them carry it. */
export interface CircleRoleOption {
	role: CircleRole;
	count: number;
}

const roleOf = (edge: GraphEdge): CircleRole => edge.label ?? null;

/** A circle's roles, most-populated first (ties alphabetical, "no role" last). */
export function circleRoles(hood: Neighborhood): CircleRoleOption[] {
	const counts = new Map<CircleRole, number>();
	for (const edge of hood.edges) {
		if (edge.kind !== 'membership') continue;
		counts.set(roleOf(edge), (counts.get(roleOf(edge)) ?? 0) + 1);
	}
	const rank = ({ role }: CircleRoleOption) => (role === null ? 1 : 0);
	return [...counts]
		.map(([role, count]) => ({ role, count }))
		.sort(
			(a, b) => rank(a) - rank(b) || b.count - a.count || (a.role ?? '').localeCompare(b.role ?? '')
		);
}

function withRoles(hood: Neighborhood, roles: ReadonlySet<CircleRole>): Neighborhood {
	const edges = hood.edges.filter((e) => e.kind !== 'membership' || roles.has(roleOf(e)));
	const reached = new Set(edges.flatMap((e) => [e.source, e.target]));
	return { ...hood, edges, nodes: hood.nodes.filter((n) => reached.has(n.id)) };
}

/** The roles open after another expansion, `undefined` once all are; it only widens, so a resync reopens all the reader has seen. */
export function rolesOpenAfter(
	expanded: boolean,
	before: ReadonlySet<CircleRole> | undefined,
	chosen: ReadonlySet<CircleRole>,
	all: ReadonlySet<CircleRole>
): ReadonlySet<CircleRole> | undefined {
	if (expanded && before === undefined) return undefined;
	const open = new Set([...(before ?? []), ...chosen]);
	return [...all].every((role) => open.has(role)) ? undefined : open;
}

/** Merges one node's neighbourhood into a new model; for a circle `roles` narrows the reveal to those roles' members. */
export async function expandNode(
	source: GraphDataSource,
	model: GraphModel,
	nodeId: string,
	roles?: ReadonlySet<CircleRole>
): Promise<GraphModel> {
	const hood = await source.neighborhood(nodeId);
	if (!hood) return model;
	return absorb(model, roles && hood.center.kind === 'circle' ? withRoles(hood, roles) : hood);
}

/** Rebuilds an explored model on a fresh snapshot, replaying expansions in order and skipping nodes no longer reached, so a save keeps what was opened. */
export async function rebuildExplored(
	source: GraphDataSource,
	centerId: string,
	expandedIds: Iterable<string>,
	depth = 1,
	circleRolesChosen: ReadonlyMap<string, ReadonlySet<CircleRole>> = new Map()
): Promise<GraphModel> {
	let model = await buildEgoNetwork(source, centerId, depth);
	for (const id of expandedIds) {
		if (!model.nodes.some((n) => n.id === id)) continue;
		model = await expandNode(source, model, id, circleRolesChosen.get(id));
	}
	return model;
}
