import type { TreeCircle } from '../../../circles/tree';
import type { Viewer } from '../../access/visibility';

// Read in one query and built in memory (`#lib/circles/tree.js`), so no card or row asks again.

/** The circle nesting, read through the access layer. */
export interface CircleTreeReads {
	/** Every circle `viewer` may see, scoped by `circleTreeVisibleTo`. */
	treeVisibleTo(viewer: Viewer): Promise<TreeCircle[]>;
}

export interface CircleTreeDeps {
	tree: CircleTreeReads;
}

/** The nesting as `viewer` sees it, flat; `circleTree` builds it. */
export async function readCircleTree(deps: CircleTreeDeps, viewer: Viewer): Promise<TreeCircle[]> {
	return deps.tree.treeVisibleTo(viewer);
}
