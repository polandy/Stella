import { untrack } from 'svelte';
import type { ExplorerController } from '#lib/graph/cytoscape/explorer.js';
import { buildStylesheet } from '#lib/graph/cytoscape/stylesheet.js';
import { paletteFromDom } from '#lib/graph/cytoscape/theme.js';
import type { ExplorerEvent } from '#lib/graph/explorer-state.js';
import type { ArrangementKey } from '#lib/graph/layout/arrangements.js';
import { isParentSlot } from '#lib/graph/model/missing-parents.js';
import { treeRelaidFor } from '#lib/graph/tree-view.js';
import type { ExplorerView } from './explorer-view.svelte';

export interface ExplorerSyncInput {
	controller: () => ExplorerController | null;
	ready: () => boolean;
	view: () => ExplorerView;
	arrangedBy: () => ArrangementKey;
	selected: () => string | null;
	path: () => { nodeIds: string[] } | null;
	dispatch: (event: ExplorerEvent) => Promise<void>;
	arrangeNow: (key: ArrangementKey) => void;
	reducedMotion: boolean;
}

/** Pushes what the model and the reader's choices say to the canvas once it is up. Call during component init. */
export function explorerSync(input: ExplorerSyncInput) {
	// A newcomer to a group needs the map settled afresh, since a group's members must stand together (docs/dev/02 §2.7).
	let placedInGroups = new Map<string, string>();
	/** Set when joining a group settled the map, so an arrangement asked for then is not run twice. */
	let settledForGroups = false;
	/** Who the canvas held when it last took the map in, so the tree knows when somebody came. */
	let onCanvas = new Set<string>();

	const nodeIdsOf = (els: ReturnType<ExplorerView['elements']>) =>
		new Set(els.filter((e) => e.group === 'nodes').map((e) => e.data.id as string));

	// The one place a stylesheet is built, so re-theming never drops the label toggle.
	function stylesheet() {
		const view = input.view();
		return buildStylesheet(paletteFromDom(), {
			edgeLabels: view.labelsFit,
			reducedMotion: input.reducedMotion,
			familyTree: view.rolesInstead
		});
	}

	// Push the full (expanded) element set to the renderer whenever the model grows.
	$effect(() => {
		const view = input.view();
		const els = view.elements();
		const groupOf = view.grouping?.groupOf ?? new Map<string, string>();
		const arranged = input.arrangedBy();
		const canvas = input.controller();
		if (!input.ready() || !canvas) return;
		const nodeIds = nodeIdsOf(els);
		// A slot is nobody arriving: it relays the tree but leaves the selection.
		const people = new Set([...nodeIds].filter((id) => !isParentSlot(id)));
		const arrival = treeRelaidFor(arranged, onCanvas, people);
		const slotsCame = [...nodeIds].some((id) => isParentSlot(id) && !onCanvas.has(id));
		onCanvas = nodeIds;
		canvas.setGraph(els, { arrangedNext: arrival || slotsCame });
		const joined = [...groupOf].some(([id, group]) => placedInGroups.get(id) !== group);
		placedInGroups = groupOf;
		if (joined || slotsCame) settledForGroups = true;
		if (arrival) void input.dispatch({ type: 'treeRelaid' });
		if (joined || arrival || slotsCame) untrack(() => input.arrangeNow(input.arrangedBy()));
	});
	// Apply filtering as show/hide (no re-layout).
	$effect(() => {
		const { nodes, edges } = input.view().shownIds();
		const canvas = input.controller();
		if (!input.ready() || !canvas) return;
		canvas.setVisible(nodes, edges);
	});
	// A group dissolved, or grouping switched off, takes its selection with it.
	$effect(() => {
		const groupIds = new Set(input.view().grouping?.groups.map((g) => g.id));
		void input.dispatch({ type: 'groupsDrawn', groupIds });
	});
	// Selection / path highlighting.
	$effect(() => {
		const canvas = input.controller();
		if (!input.ready() || !canvas) return;
		const path = input.path();
		if (path) canvas.highlightPath(path.nodeIds);
		else canvas.highlightNeighborhood(input.selected());
	});
	// Naming every line is a re-style, not a re-layout.
	$effect(() => {
		const sheet = stylesheet();
		const growNames = !input.view().rolesInstead;
		const canvas = input.controller();
		if (!input.ready() || !canvas) return;
		canvas.setStylesheet(sheet, { growNames });
	});

	return {
		stylesheet,
		retheme() {
			input.controller()?.setStylesheet(stylesheet(), { growNames: !input.view().rolesInstead });
		},
		/** Takes in the map the canvas was just built with, so the first change is measured against it. */
		seed() {
			const view = input.view();
			placedInGroups = view.grouping?.groupOf ?? new Map();
			onCanvas = nodeIdsOf(view.elements());
		},
		get settledForGroups() {
			return settledForGroups;
		},
		set settledForGroups(settled: boolean) {
			settledForGroups = settled;
		}
	};
}
