import { MAX_PARENTS } from '#lib/relationships/exclusions.js';
import type { RelationshipSide } from '#lib/relationships/type-options.js';
import type { Relation } from './types';

// *Add all* (docs/dev/02 §2.4): claims storable as one `relationship.addMany` with one *Undo*; only parent claims, as worked-out relatives are answered one at a time.

/** A claim as far as batching cares. */
export interface BatchableClaim {
	relation: Relation;
	fromId: string;
	toId: string;
}

/** Claims stored as one batch: `reverse` reads "child of" (subject is the child), `forward` reads "parent of". */
export interface AddAllBatch {
	subjectId: string;
	side: RelationshipSide;
	targetIds: string[];
}

/** The claims grouped by one end, keeping first-seen order between and within groups. */
function groupBy<T>(items: readonly T[], keyOf: (item: T) => string): Map<string, T[]> {
	const groups = new Map<string, T[]>();
	for (const item of items) {
		const key = keyOf(item);
		groups.set(key, [...(groups.get(key) ?? []), item]);
	}
	return groups;
}

/** The batches among `claims`, child-first then by parent; each claim in one batch at most, lone claims and batches the parent cap would refuse are not offered. */
export function addAllBatches(
	claims: readonly BatchableClaim[],
	parentsOnRecord: (childId: string) => number
): AddAllBatch[] {
	const parentClaims = claims.filter((claim) => claim.relation === 'parent');
	const batches: AddAllBatch[] = [];
	const taken = new Set<BatchableClaim>();

	for (const [childId, group] of groupBy(parentClaims, (claim) => claim.toId)) {
		if (group.length < 2 || parentsOnRecord(childId) + group.length > MAX_PARENTS) continue;
		batches.push({
			subjectId: childId,
			side: 'reverse',
			targetIds: group.map((claim) => claim.fromId)
		});
		for (const claim of group) taken.add(claim);
	}

	const left = parentClaims.filter((claim) => !taken.has(claim));
	for (const [parentId, group] of groupBy(left, (claim) => claim.fromId)) {
		if (group.length < 2) continue;
		batches.push({
			subjectId: parentId,
			side: 'forward',
			targetIds: group.map((claim) => claim.toId)
		});
	}
	return batches;
}
