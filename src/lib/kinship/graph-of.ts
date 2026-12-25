import { FORMER_RELATIONSHIP_STATUS, WIDOWED_READING } from '../relationships/status';
import { tieReading, type LifeFacts } from '../relationships/widowed';
import {
	PARENT_CHILD_TYPE_KEY,
	PARTNER_TYPE_KEYS,
	SIBLING_TYPE_KEY
} from '../relationships/type-keys';
import type { ParentKind } from '../relationships/parent-kinds';
import type { KinPerson, KinshipGraph, Pair, ParentEdge, PartnerEdge } from './kinship';

// Pure, so the kinship read and a batch checked before it is written build the graph by one rule.

/** A visible link as the kinship engine reads it: its two ends, its type and whether it holds. */
export interface KinshipLinkRow {
	fromId: string;
	toId: string;
	key: string;
	status: string;
	/** The day the link began, where entered; kept for partner links only. */
	sinceDate?: string | null;
	/** The day the link ended, where entered; read for partner links only. */
	untilDate?: string | null;
	/** A parent link's kind; biological when unsaid. */
	parentKind?: ParentKind | null;
}

/** The engine's input from rows already scoped to the viewer; `people` say who has died. */
export function kinshipGraphOf(
	people: readonly KinPerson[],
	rows: readonly KinshipLinkRow[]
): KinshipGraph {
	const parentEdges: ParentEdge[] = [];
	const siblingEdges: Pair[] = [];
	const partnerEdges: PartnerEdge[] = [];
	const storedPairs: Pair[] = [];
	const byId = new Map(people.map((person) => [person.id, person]));
	const lifeOf = (id: string): LifeFacts => ({
		isDeceased: byId.get(id)?.isDeceased ?? false,
		deathDate: byId.get(id)?.deathDate ?? null
	});
	for (const row of rows) {
		// Every visible pair counts as stored, so an existing link is never re-derived.
		storedPairs.push({ a: row.fromId, b: row.toId });
		if (row.key === PARENT_CHILD_TYPE_KEY)
			parentEdges.push({
				parentId: row.fromId,
				childId: row.toId,
				kind: row.parentKind ?? undefined
			});
		else if (row.key === SIBLING_TYPE_KEY) siblingEdges.push({ a: row.fromId, b: row.toId });
		else if (PARTNER_TYPE_KEYS.includes(row.key)) {
			// The link stays on record either way; `former` only stops the derivation.
			const { reading, endDay } = tieReading(
				{ typeKey: row.key, status: row.status, untilDate: row.untilDate ?? null },
				lifeOf(row.fromId),
				lifeOf(row.toId)
			);
			partnerEdges.push({
				a: row.fromId,
				b: row.toId,
				former: reading === FORMER_RELATIONSHIP_STATUS,
				sinceDate: row.sinceDate ?? null,
				...(reading === WIDOWED_READING ? { widowed: true, endDay } : {})
			});
		}
	}
	return { people, parentEdges, siblingEdges, partnerEdges, storedPairs };
}
