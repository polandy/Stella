import type { CyElement } from './elements';
import type { Arrangement, Size } from '../layout/geometry';
import type { Spacing } from '../layout/density';
import type { Point } from './placement';
import type { Captions } from './tree-canvas';
import type { CyStyle } from './stylesheet';
import type { Outside } from './viewport';

export interface ExplorerHandlers {
	onTapNode: (id: string) => void;
	onTapBackground: () => void;
	/** A person let go after a drag while the arrangement keeps drags to their row. */
	onDropNode?: (id: string, at: Point) => void;
	/** Who of the family tree stands off screen to either side, each time that changes. */
	onOutside?: (outside: Outside) => void;
}

/** What the controller needs beyond the core; the core already carries its own container. */
export interface ControllerOptions extends ExplorerHandlers {
	reducedMotion: boolean;
	/** Screen pixels the toolbar covers at the top, from the start — see `setTopInset`. */
	topInset?: number;
	/** How far apart people are set, from the start — see `setSpacing`. */
	spacing?: Spacing;
	/** Device pixels per CSS pixel, which bounds how far out names are still drawn; default 1. */
	pixelRatio?: number;
}

export interface ExplorerOptions extends ControllerOptions {
	container: HTMLElement;
	elements: CyElement[];
	stylesheet: CyStyle[];
}

export interface ExplorerController {
	/** Reconcile the full element set: only newcomers are placed; with `arrangedNext` they wait for the next arrangement. */
	setGraph(elements: CyElement[], options?: { arrangedNext?: boolean }): void;
	/** Arrange the whole map afresh by the forces between people, and frame it. */
	arrange(): void;
	/** Glide into an arrangement worked out elsewhere and frame it; `captions` names the shelf. */
	arrangeAt(arrangement: Arrangement, captions?: Captions): void;
	/** How much room a node takes, its name included, in model units; `badge: false` leaves out its "+N". */
	sizeOf(nodeId: string, options?: { badge?: boolean }): Size;
	/** How wide a person's disc is drawn, in model units, without the name under it; 0 for nobody. */
	discOf(nodeId: string): number;
	/** Screen pixels the toolbar covers at the top; framing keeps the map below them. */
	setTopInset(pixels: number): void;
	/** Screen pixels a panel covers at the right or bottom; the next framing keeps clear of them. */
	setCovered(covered: { right: number; bottom: number }): void;
	/** How far apart people are set; moves nobody until the next expand or arrangement. */
	setSpacing(spacing: Spacing): void;
	/** Show only these node/edge ids (filtering), without a re-layout. */
	setVisible(nodeIds: Set<string>, edgeIds: Set<string>): void;
	/** Dim everything except the node and its immediate neighbourhood (null clears). */
	highlightNeighborhood(nodeId: string | null): void;
	/** Emphasise a connection path and dim the rest (null clears). */
	highlightPath(nodeIds: string[] | null): void;
	/** Smoothly centre and zoom onto a node. */
	focus(nodeId: string): void;
	/** Where every node shown stands, in model units — what the keyboard walks (docs/dev/05 §5.8). */
	positions(): Map<string, Point>;
	/** Ring the keyboard's node (null clears) and bring it into view. */
	markCursor(nodeId: string | null): void;
	/** Reframe after a full-screen change, unless the reader has panned or zoomed since. */
	screenChanged(): void;
	/** Pans the view one screen towards `side`, where the edge hint says people stand. */
	stepToward(side: keyof Outside): void;
	/** Re-theme the canvas; `growNames` grows the selection's names while zoomed out. */
	setStylesheet(stylesheet: CyStyle[], options?: { growNames?: boolean }): void;
	/** Tear the canvas down. Idempotent, and every other method no-ops afterwards. */
	destroy(): void;
}
