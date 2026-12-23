import type { Core, CytoscapeOptions, ElementDefinition, NodeCollection } from 'cytoscape';
import { publishCanvasWidth } from './canvas-width';
import type { ControllerOptions, ExplorerController, ExplorerOptions } from './explorer-api';
import { familyIn } from '../layout/geometry';
import { DEFAULT_DENSITY, spacingFor } from '../layout/density';
import type { Point } from './placement';
import { bendLines, writeMarks } from './tree-canvas';
import { CAPTION_CLASS } from './canvas-classes';
import { roomOf, sizeOf } from './canvas-nodes';
import { trackMotion } from './motion';
import { frameOn } from './framing';
import { arrangeOn } from './arranging';
import { growNamesOn } from './name-growth';
import { dragAlongRowsOn } from './tree-dragging';
import { reconcile } from './graph-diff';
import {
	highlightNeighborhood,
	highlightPath,
	markCursor,
	nameLinesUnderPointer
} from './highlighting';

// The only folder Cytoscape is touched in, imported dynamically so the engine loads only on the explorer route (docs/dev/04 §4.11).

export type {
	ControllerOptions,
	ExplorerController,
	ExplorerHandlers,
	ExplorerOptions
} from './explorer-api';

/** The furthest out the canvas zooms, whether by the reader or to reveal newcomers. */
const MIN_ZOOM = 0.2;
/** The closest the canvas zooms, whether by the reader or when framing a small map. */
const MAX_ZOOM = 2.5;

/** The controller over an existing core, split from {@link createExplorer} so tests can drive a headless core. */
export function explorerFromCore(cy: Core, opts: ControllerOptions): ExplorerController {
	const duration = opts.reducedMotion ? 0 : 350;
	let spacing = opts.spacing ?? spacingFor(DEFAULT_DENSITY);

	publishCanvasWidth(cy);
	const motion = trackMotion(cy);
	const framing = frameOn(cy, motion, {
		topInset: opts.topInset ?? 0,
		pixelRatio: opts.pixelRatio ?? 1,
		duration,
		...(opts.onOutside ? { onOutside: opts.onOutside } : {})
	});
	const arranging = arrangeOn(cy, { motion, framing, spacing: () => spacing, duration });

	cy.on('tap', 'node', (e) => opts.onTapNode(e.target.id()));
	cy.on('tap', (e) => {
		if (e.target === cy) opts.onTapBackground();
	});
	nameLinesUnderPointer(cy);
	const names = growNamesOn(cy);
	const rowDrags = dragAlongRowsOn(cy, (id, at) => opts.onDropNode?.(id, at));

	/** Nothing reaches a torn-down core: the calls still in flight at teardown fall away here. */
	const alive = () => !cy.destroyed();

	// Run here, not via the constructor's `layout`, so `layoutstart` is registered and the layout can be stopped.
	arranging.glideTo(arranging.forcePositions(), false);

	return {
		setGraph(elements, { arrangedNext = false } = {}) {
			if (!alive()) return;
			// With motion, a newcomer starts on the person it was opened from and travels out.
			const { placements, newcomers, wasEmpty } = reconcile(cy, elements, {
				edgeLength: spacing.edgeLength,
				startAtOrigin: duration !== 0 || arrangedNext
			});
			// Nobody moves for a removal or a re-push of the same set; an empty canvas gets a full arrangement.
			if (newcomers === 0) return;
			if (wasEmpty) arranging.glideTo(arranging.forcePositions(), false);
			else if (!arrangedNext) arranging.bringIn(placements);
		},

		arrange() {
			if (!alive()) return;
			rowDrags.setOn(false);
			writeMarks(cy, {}, undefined);
			bendLines(cy, { bows: new Map() }, (node) => node.position());
			arranging.glideTo(arranging.forcePositions(), !opts.reducedMotion);
		},

		arrangeAt({ positions, bows, routes, dottedLines, outsideFamily, bridges }, captions = {}) {
			if (!alive()) return;
			rowDrags.setOn(captions.rowDrags === true);
			bendLines(
				cy,
				{ bows, routes, dottedLines },
				(node) => positions.get(node.id()) ?? node.position()
			);
			const marks = writeMarks(cy, { outsideFamily, bridges }, captions.outsideFamily);
			// The core family is what is framed first, should all of it not fit at a readable size.
			const family = captions.keepNamesDrawn
				? (captions.coreFamily ?? familyIn({ positions, outsideFamily }))
				: undefined;
			arranging.glideTo(new Map([...positions, ...marks]), !opts.reducedMotion, family);
		},

		sizeOf(nodeId, { badge = true } = {}) {
			const node = cy.$id(nodeId);
			if (!alive() || node.empty()) return { width: 0, height: 0 };
			return badge ? sizeOf(node) : roomOf(node);
		},

		discOf(nodeId) {
			if (!alive()) return 0;
			const size: unknown = cy.$id(nodeId).data('size');
			return typeof size === 'number' ? size : 0;
		},

		setTopInset(pixels) {
			framing.setTopInset(pixels);
		},

		setCovered(next) {
			framing.setCovered(next);
		},

		setSpacing(next) {
			spacing = next;
		},

		setVisible(nodeIds, edgeIds) {
			if (!alive()) return;
			cy.batch(() => {
				// The caption is nobody to filter: it stands whatever is shown.
				cy.nodes()
					.filter((n) => !n.hasClass(CAPTION_CLASS))
					.forEach((n) => {
						n.toggleClass('filtered-out', !nodeIds.has(n.id()));
					});
				cy.edges().forEach((e) => {
					e.toggleClass('filtered-out', !edgeIds.has(e.id()));
				});
			});
			framing.recount();
		},

		highlightNeighborhood(nodeId) {
			if (!alive()) return;
			highlightNeighborhood(cy, nodeId);
		},

		highlightPath(nodeIds) {
			if (!alive()) return;
			highlightPath(cy, nodeIds);
		},

		focus(nodeId) {
			if (!alive()) return;
			const node = cy.$id(nodeId);
			if (node.empty()) return;
			framing.focusOn(node);
		},

		positions() {
			if (!alive()) return new Map<string, Point>();
			const shown = cy
				.nodes()
				.filter((n) => !n.hasClass('filtered-out') && !n.hasClass(CAPTION_CLASS)) as NodeCollection;
			return new Map(shown.map((n) => [n.id(), { ...n.position() }] as const));
		},

		markCursor(nodeId) {
			if (!alive()) return;
			const node = markCursor(cy, nodeId);
			if (node) framing.bringIntoView(node);
		},

		stepToward(side) {
			if (!alive()) return;
			framing.stepToward(side);
		},

		screenChanged() {
			if (!alive()) return;
			framing.screenChanged();
		},

		setStylesheet(stylesheet, { growNames = false } = {}) {
			names.restyle(stylesheet, growNames);
		},

		destroy() {
			if (!alive()) return;
			motion.stopLayouts();
			// Destroying the core halts and empties every animation queue.
			cy.destroy();
		}
	};
}

export async function createExplorer(opts: ExplorerOptions): Promise<ExplorerController> {
	const cytoscape = (await import('cytoscape')).default;

	// Built empty so the first layout runs where teardown can see it, and Cytoscape's default `grid` never arranges.
	const cy: Core = cytoscape({
		container: opts.container,
		style: opts.stylesheet as unknown as CytoscapeOptions['style'],
		minZoom: MIN_ZOOM,
		maxZoom: MAX_ZOOM,
		wheelSensitivity: 0.25,
		boxSelectionEnabled: false
	});
	cy.batch(() => cy.add(opts.elements as unknown as ElementDefinition[]));

	// Cytoscape caches the container's page offset; re-measure before each pointer event so content shifting above it cannot misdirect taps.
	const renderer = (
		cy as unknown as { renderer(): { invalidateContainerClientCoordsCache(): void } }
	).renderer();
	const forgetWhereItWas = () => renderer.invalidateContainerClientCoordsCache();
	const listening = new AbortController();
	for (const type of POINTER_EVENTS) {
		opts.container.addEventListener(type, forgetWhereItWas, {
			capture: true,
			passive: true,
			signal: listening.signal
		});
	}

	const controller = explorerFromCore(cy, {
		...opts,
		pixelRatio:
			opts.pixelRatio ?? (typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1)
	});
	return {
		...controller,
		destroy() {
			listening.abort();
			controller.destroy();
		}
	};
}

/** The events Cytoscape reads a pointer's page position from. */
const POINTER_EVENTS = ['mousedown', 'mousemove', 'mouseup', 'touchstart', 'touchmove', 'wheel'];
