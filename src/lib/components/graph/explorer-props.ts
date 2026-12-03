import type { GraphModel } from '#lib/graph/model/types.js';

export interface GraphExplorerProps {
	/** Delivered once by the server; explored entirely client-side. */
	graph: GraphModel;
	centerId: string | null;
	/** Embedded on a person's page: the toolbar drops finding a person elsewhere (docs/dev/05 §5.5). */
	compact?: boolean;
	/** A node on the last ring cannot be expanded; its peek offers the full graph. `Infinity` on the explorer route. */
	maxRings?: number;
	/** Where "Open in the graph" leads from the peek panel; absent hides it. */
	fullGraphHref?: (nodeId: string) => string;
	/** Trace the chain to this person as soon as the canvas is up (docs/dev/05 §5.5). */
	tracePathTo?: string | null;
	/** Asks for full screen on mount, while the tap still counts as the reader's own gesture (docs/dev/05 §5.5). */
	startFullscreen?: boolean;
	/** Told when full screen is left, so a preview can take the frame's place again. */
	onFullscreenExit?: () => void;
	/** Given, the toolbar carries *Shrink map* left of full screen (docs/dev/05 §5.5). */
	onShrink?: () => void;
	/** Told once the canvas has drawn itself, so a picture standing in for it can fade out. */
	onReady?: () => void;
	/** `canAddRelationshipTo`, decided by the page: the tree then offers a slot per missing parent (docs/dev/02 §2.7). */
	mayAddParents?: boolean;
}
