import type { NodeKind } from '#lib/graph/model/types.js';

/** A node of the visible graph, as far as centring is concerned. */
export interface CentrableNode {
	id: string;
	kind: NodeKind;
	/** The node's name, for the way back to its page. */
	label?: string;
}

/** Who the explorer opens on, and whether a link asked for them. */
export interface Center {
	id: string | null;
	/** True only when the link named the centre; only then is a way back owed (docs/dev/05 §5.5). */
	asked: boolean;
}

/** Asked-for node, else the member's own person (§2.1.3), else the first visible; anyone the viewer cannot see is skipped, as a link may name someone they have no business seeing. */
export function chooseCenter(
	nodes: readonly CentrableNode[],
	requested: string | null,
	selfContactId: string | null
): Center {
	const ids = new Set(nodes.map((node) => node.id));
	if (requested && ids.has(requested)) return { id: requested, asked: true };
	if (selfContactId && ids.has(selfContactId)) return { id: selfContactId, asked: false };
	return { id: nodes.find((node) => node.kind === 'person')?.id ?? null, asked: false };
}

/** The page a centre was opened from: where it goes, what it is called, and what it is. */
export interface WayBack {
	kind: NodeKind;
	href: string;
	name: string;
}

/** Where each kind of centre goes back to — the one place those two routes are spelled out. */
const WAY_BACK_ROUTES: Record<NodeKind, string> = { person: '/contacts', circle: '/circles' };

/** Only for a centre the link asked for; a node with no name is owed nothing rather than an empty label. */
export function wayBackTo(nodes: readonly CentrableNode[], center: Center): WayBack | null {
	if (!center.asked || center.id === null) return null;
	const node = nodes.find((candidate) => candidate.id === center.id);
	if (!node?.label) return null;
	return { kind: node.kind, href: `${WAY_BACK_ROUTES[node.kind]}/${node.id}`, name: node.label };
}

/** The `?path=` target, or null for anyone invisible or the centre itself (docs/dev/05 §5.5). */
export function chosenPathTarget(
	nodes: readonly CentrableNode[],
	requested: string | null,
	centerId: string | null
): string | null {
	if (!requested || requested === centerId) return null;
	return nodes.some((node) => node.id === requested) ? requested : null;
}
