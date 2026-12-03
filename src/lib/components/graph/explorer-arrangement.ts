import { coreFamilyOf } from '#lib/graph/model/core-family.js';
import { slotPlaces } from '#lib/graph/model/missing-parents.js';
import type { ExplorerController } from '#lib/graph/cytoscape/explorer.js';
import type { ArrangementKey } from '#lib/graph/layout/arrangements.js';
import { circleClustersLayout } from '#lib/graph/layout/circle-clusters.js';
import { DEFAULT_NODE_SIZE } from '#lib/graph/layout/geometry.js';
import { familyTreeLayout } from '#lib/graph/layout/family-tree.js';
import { ordersAfterDrop, type RowOrders } from '#lib/graph/layout/tree-order.js';
import type { Translate } from '#lib/i18n/translate.js';
import type { ExplorerView } from './explorer-view.svelte';
import type { PreferenceStores } from './kept-preferences';

export interface ExplorerArrangementInput {
	controller: () => ExplorerController | null;
	view: () => ExplorerView;
	arrangedBy: () => ArrangementKey;
	centerId: () => string | null;
	stores: () => PreferenceStores;
	/** Where this centre's dragged tree rows are kept. */
	treeKey: string;
}

/** Lays the map out on the canvas: the free arrangement, the family tree with its dragged rows, the circles. */
export function explorerArrangement(input: ExplorerArrangementInput, t: Translate) {
	/** The rows the reader dragged this centre's tree into (docs/dev/05 §5.8). */
	let treeOrders: RowOrders = [];

	// A filtered-out node has nothing to measure and gets the usual room; the tree leaves the badge out.
	const measuredOn = (canvas: ExplorerController, options?: { badge: boolean }) => (id: string) => {
		const size = canvas.sizeOf(id, options);
		return size.width > 0 ? size : DEFAULT_NODE_SIZE;
	};

	// Placed by the unfiltered links, a filter only hides lines; each plus then stands over its child.
	const treeLayout = (canvas: ExplorerController) => {
		const view = input.view();
		const laid = familyTreeLayout(
			view.drawnVisible,
			measuredOn(canvas, { badge: false }),
			treeOrders,
			view.drawn.edges
		);
		const slots = slotPlaces(view.slots, laid.positions, (id) => canvas.discOf(id));
		return { ...laid, positions: new Map([...laid.positions, ...slots]) };
	};

	function arrangeNow(key: ArrangementKey) {
		const canvas = input.controller();
		if (!canvas) return;
		const view = input.view();
		const centerId = input.centerId();
		if (key === 'force') return canvas.arrange();
		if (key === 'tree') {
			canvas.arrangeAt(treeLayout(canvas), {
				outsideFamily: t('graph.tree.outsideFamily'),
				keepNamesDrawn: true,
				...(centerId ? { coreFamily: coreFamilyOf(view.drawn, centerId) } : {}),
				rowDrags: true
			});
			return;
		}
		canvas.arrangeAt(
			circleClustersLayout(view.drawn, measuredOn(canvas), view.grouping ?? undefined)
		);
	}

	/** A drop in the tree snaps the person into their row, and the tree is laid out around it. */
	function onDropNode(id: string, at: { x: number }) {
		const canvas = input.controller();
		if (!canvas || input.arrangedBy() !== 'tree') return;
		const laid = treeLayout(canvas);
		const next = ordersAfterDrop(laid.rows, laid.positions, id, at.x, treeOrders);
		if (next) {
			treeOrders = next;
			input.stores().treeOrders?.save(input.treeKey, next);
		}
		arrangeNow('tree');
	}

	return {
		arrangeNow,
		onDropNode,
		get treeOrders() {
			return treeOrders;
		},
		/** Takes the rows kept in this browser, once its preferences are loaded. */
		keepOrders(orders: RowOrders) {
			treeOrders = orders;
		}
	};
}
