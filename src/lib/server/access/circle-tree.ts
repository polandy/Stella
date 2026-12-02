import type { TreeCircle } from '../../circles/tree';
import { canViewCircle, type Viewer } from './visibility';

// Scoped here on the rows, not in the query (docs/dev/02 §2.4.2, docs/dev/03 §3.7): a hidden circle still has to be counted under a parent the reader sees.

/** One household circle as the tree's read takes it, before any scoping. */
export interface CircleTreeRow extends Omit<TreeCircle, 'hiddenChildCount'> {
	householdId: string;
	createdBy: string;
}

/** The circles `viewer` may see, a parent only when visible too, hidden private sub-circles counted; nothing else of a hidden circle leaves here. */
export function circleTreeVisibleTo(viewer: Viewer, rows: readonly CircleTreeRow[]): TreeCircle[] {
	const visible = new Set(
		rows
			.filter((r) =>
				canViewCircle(viewer, {
					householdId: r.householdId,
					ownerId: r.createdBy,
					visibility: r.visibility
				})
			)
			.map((r) => r.id)
	);
	const hiddenChildren = new Map<string, number>();
	for (const r of rows) {
		if (visible.has(r.id) || r.parentId === null || !visible.has(r.parentId)) continue;
		hiddenChildren.set(r.parentId, (hiddenChildren.get(r.parentId) ?? 0) + 1);
	}
	return rows
		.filter((r) => visible.has(r.id))
		.map(({ householdId: _household, createdBy: _owner, ...circle }) => ({
			...circle,
			parentId: circle.parentId !== null && visible.has(circle.parentId) ? circle.parentId : null,
			hiddenChildCount: hiddenChildren.get(circle.id) ?? 0
		}));
}
