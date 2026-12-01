import {
	PARENT_CHILD_TYPE_KEY,
	PARTNER_TYPE_KEYS,
	SIBLING_TYPE_KEY
} from '../../relationships/type-keys';
import type { GraphEdge, GraphModel } from './types';

// A derived kinship line is left off while the entered chain it names is drawn, and shown only where it alone connects (docs/dev/02 §2.7).

/** The links kinship is inferred from (`kinship-graph-read.ts`), so a chain of them explains it. */
const CHAIN_TYPE_KEYS: ReadonlySet<string> = new Set([
	PARENT_CHILD_TYPE_KEY,
	SIBLING_TYPE_KEY,
	...PARTNER_TYPE_KEYS
]);

/** The longest chain behind any term: a cousin via the shared grandparent; longer routes are not followed by eye, so the line stays. */
const MAX_CHAIN_LINKS = 4;

const isChainLink = (edge: GraphEdge) =>
	edge.kind === 'relationship' && edge.typeKey !== undefined && CHAIN_TYPE_KEYS.has(edge.typeKey);

/** Derived edges whose entered chain `model` holds; never `selectedId`'s, since selecting names every line around them. */
export function impliedKinshipEdgeIds(model: GraphModel, selectedId?: string | null): Set<string> {
	const neighbours = new Map<string, string[]>();
	const connect = (from: string, to: string) => {
		const list = neighbours.get(from);
		if (list) list.push(to);
		else neighbours.set(from, [to]);
	};
	for (const edge of model.edges) {
		if (!isChainLink(edge)) continue;
		connect(edge.source, edge.target);
		connect(edge.target, edge.source);
	}

	const withinReach = new Map<string, Set<string>>();
	const reachOf = (start: string): Set<string> => {
		const known = withinReach.get(start);
		if (known) return known;
		const reached = new Set([start]);
		let frontier = [start];
		for (let step = 0; step < MAX_CHAIN_LINKS && frontier.length > 0; step++) {
			const next: string[] = [];
			for (const id of frontier) {
				for (const neighbour of neighbours.get(id) ?? []) {
					if (reached.has(neighbour)) continue;
					reached.add(neighbour);
					next.push(neighbour);
				}
			}
			frontier = next;
		}
		withinReach.set(start, reached);
		return reached;
	};

	const implied = new Set<string>();
	for (const edge of model.edges) {
		if (edge.kind !== 'kinship') continue;
		if (edge.source === selectedId || edge.target === selectedId) continue;
		if (reachOf(edge.source).has(edge.target)) implied.add(edge.id);
	}
	return implied;
}
