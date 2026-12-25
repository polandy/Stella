import { reciprocalKinTerm, type KinVariant } from '../../kinship/kinship';
import { otherEndRole, type RoleTerm } from '../../relationships/roles';
import type { GraphEdge, GraphModel } from './types';

// Who everybody on the tree is to its centre, written under each name (docs/dev/05 §5.8); people tied only through others have none.

/** A role and how it is worded; the caller says it in the viewer's language. */
export interface TreeRole {
	term: RoleTerm;
	variant: KinVariant;
	/** The tie it is read from is marked former: "Wife · former" (docs/dev/02 §2.7). */
	former?: true;
	/** A death ended the tie: "Wife · widowed". */
	widowed?: true;
}

/** How many ranks a current line spans, so every former one ranks after all of them. */
const KINDS_OF_RANK = 4;

/** Which of several lines names a person: family first, worked-out last, a current tie before an ended one. */
function rank(edge: GraphEdge): number {
	const ended = edge.former ? KINDS_OF_RANK : 0;
	if (edge.kind === 'kinship') return 3;
	if (edge.category === 'family') return ended + 0;
	if (edge.category === 'romantic') return ended + 1;
	return ended + 2;
}

/** What `edge`'s far end is to `centerId`, or null when the line names nothing. */
export function roleBy(
	edge: GraphEdge,
	centerId: string,
	otherWording: KinVariant
): TreeRole | null {
	if (edge.kind === 'kinship' && edge.kin) {
		// The line names its source's role towards its target (`kinship-edges.ts`).
		return edge.source === centerId
			? { term: reciprocalKinTerm(edge.kin.term), variant: otherWording }
			: { term: edge.kin.term, variant: edge.kin.variant };
	}
	if (edge.kind !== 'relationship' || edge.typeKey === undefined) return null;
	const side = edge.source === centerId ? 'forward' : 'reverse';
	const term = otherEndRole({ typeKey: edge.typeKey, side });
	if (term === null) return null;
	if (edge.former) return { term, variant: otherWording, former: true };
	if (edge.widowed) return { term, variant: otherWording, widowed: true };
	return { term, variant: otherWording };
}

/** The role of everybody tied to `centerId` by a line of their own, keyed by their id. */
export function rolesTowards(graph: GraphModel, centerId: string): Map<string, TreeRole> {
	const people = new Map(graph.nodes.filter((n) => n.kind === 'person').map((n) => [n.id, n]));
	const best = new Map<string, { role: TreeRole; rank: number }>();
	for (const edge of graph.edges) {
		if (edge.source !== centerId && edge.target !== centerId) continue;
		const otherId = edge.source === centerId ? edge.target : edge.source;
		const other = people.get(otherId);
		if (!other || otherId === centerId) continue;
		const role = roleBy(edge, centerId, other.wording ?? 'neutral');
		if (role === null) continue;
		const known = best.get(otherId);
		if (!known || rank(edge) < known.rank) best.set(otherId, { role, rank: rank(edge) });
	}
	return new Map([...best].map(([id, { role }]) => [id, role]));
}
