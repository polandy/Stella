<script lang="ts">
	import { onDestroy, onMount, tick, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { addParentPath } from '#lib/people/sections.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import {
		escapeLetsGo,
		explorerAfter,
		explorerAtOpen,
		type ExplorerCommand,
		type ExplorerEvent
	} from '#lib/graph/explorer-state.js';
	import { treeRelaidFor } from '#lib/graph/tree-view.js';
	import { createExplorer, type ExplorerController } from '#lib/graph/cytoscape/explorer.js';
	import type { Outside } from '#lib/graph/cytoscape/viewport.js';
	import { coreFamilyOf } from '#lib/graph/model/core-family.js';
	import GraphOffScreen from './GraphOffScreen.svelte';
	import { buildStylesheet } from '#lib/graph/cytoscape/stylesheet.js';
	import { paletteFromDom } from '#lib/graph/cytoscape/theme.js';
	import { findConnectionPath } from '#lib/graph/model/connection-path.js';
	import { circleRoles } from '#lib/graph/model/ego-network.js';
	import { canExpand } from '#lib/graph/model/rings.js';
	import { withoutDerivedLinks } from '#lib/graph/model/graph-model.js';
	import { inMemoryGraphSource } from '#lib/graph/model/in-memory-source.js';
	import { isParentSlot, slotPlaces } from '#lib/graph/model/missing-parents.js';
	import { openingFilterKeys } from '#lib/graph/model/view-filters.js';
	import type { ArrangementKey } from '#lib/graph/layout/arrangements.js';
	import { circleClustersLayout } from '#lib/graph/layout/circle-clusters.js';
	import { familyTreeLayout } from '#lib/graph/layout/family-tree.js';
	import { ordersAfterDrop, type RowOrders } from '#lib/graph/layout/tree-order.js';
	import { DEFAULT_NODE_SIZE } from '#lib/graph/layout/geometry.js';
	import { spacingFor } from '#lib/graph/layout/density.js';
	import type { GraphModel } from '#lib/graph/model/types.js';
	import { exploredMap } from './explored-map.svelte';
	import { explorerView } from './explorer-view.svelte';
	import { frameFullscreen } from './frame-fullscreen.svelte';
	import { loadKeptPreferences, type PreferenceStores } from './kept-preferences';
	import { watchTheme } from './theme-watch';
	import GraphAlone from './GraphAlone.svelte';
	import GraphCanvas from './GraphCanvas.svelte';
	import GraphExportDialog from './GraphExportDialog.svelte';
	import GraphPeek from './GraphPeek.svelte';
	import GraphToolbar from './GraphToolbar.svelte';

	interface Props {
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
	let {
		graph,
		centerId,
		compact = false,
		maxRings = Number.POSITIVE_INFINITY,
		fullGraphHref,
		tracePathTo = null,
		startFullscreen = false,
		onFullscreenExit,
		onShrink,
		onReady,
		mayAddParents = false
	}: Props = $props();

	const t = useTranslate();

	// A prop, not a constant: a person's page hands a fresh snapshot after a save.
	const source = $derived(inMemoryGraphSource(graph));
	// Stored links only: a derived edge names a chain rather than being one (docs/dev/02 §2.7).
	const pathSource = $derived(inMemoryGraphSource(withoutDerivedLinks(graph)));

	const reducedMotion =
		typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

	let frame: HTMLDivElement;
	let container = $state<HTMLDivElement>();
	let controller: ExplorerController | null = null;
	let ready = $state(false);

	const explored = exploredMap(() => source);
	// Transitions are `explorer-state.ts`; raw and read one derived per field, so an event re-runs only what reads it.
	let ui = $state.raw(untrack(() => explorerAtOpen({ centerId, compact })));
	const selected = $derived(ui.selected);
	const pathMode = $derived(ui.pathMode);
	const path = $derived(ui.path);
	const density = $derived(ui.density);
	const arrangedBy = $derived(ui.arrangedBy);
	const roleOptions = $derived(ui.circleRoles.options);
	const chosenRoles = $derived(ui.circleRoles.chosen);
	const openingFilters = openingFilterKeys(untrack(() => compact));

	/** Where this browser keeps the reader's habits, once loaded (`kept-preferences.ts`). */
	let stores: PreferenceStores = {};
	/** The rows the reader dragged this centre's tree into (docs/dev/05 §5.8). */
	let treeOrders: RowOrders = [];
	const treeKey = untrack(() => centerId ?? '');

	/** Moves the state on, then carries out what it asks for; settles once all of it has. */
	async function dispatch(event: ExplorerEvent): Promise<void> {
		// Untracked: a dispatching effect must not depend on the state it writes.
		const step = explorerAfter(
			untrack(() => ui),
			event
		);
		ui = step.state;
		await Promise.all(untrack(() => step.commands.map(carryOut)));
	}

	async function carryOut(command: ExplorerCommand): Promise<void> {
		switch (command.kind) {
			case 'expand':
				return expand(command.id);
			case 'tracePath': {
				const found = await findConnectionPath(pathSource, command.from, command.to);
				if (found) explored.merge(found.model);
				return dispatch({ type: 'pathTraced', path: found });
			}
			case 'arrange':
				// Leaving the tree may bring the groups back; they settle the map themselves (see below).
				settledForGroups = false;
				await tick();
				if (!settledForGroups) arrangeNow(command.key);
				return;
			case 'keepSwitch':
				return stores.switches?.save(command.name, command.on);
			case 'keepDensity':
				return stores.density?.save(command.density);
			case 'respace':
				// Only the free arrangement re-runs on a new density; the tree and circles follow on the next expand.
				controller?.setSpacing(spacingFor(command.density));
				if (command.rearrange) controller?.arrange();
				return;
			case 'keepViews':
				return stores.views?.save(command.views);
			case 'leftFullscreen':
				return onFullscreenExit?.();
			case 'screenChanged':
				return controller?.screenChanged();
		}
	}

	// What the map shows, worked out from what was opened up and how it is looked at.
	const view = explorerView(
		{
			graph: () => graph,
			model: () => explored.model,
			ui: () => ui,
			centerId: () => centerId,
			compact: () => compact,
			maxRings: () => maxRings,
			mayAddParents: () => mayAddParents
		},
		t
	);
	// The tree goes out as it is shown, in the tree arrangement only (docs/dev/02 §2.7).
	let exporting = $state(false);

	// A primitive, so growing the model does not reset it; `explorer-state.ts` drops an answer for a circle since left.
	const peekCircleId = $derived(view.peekNode?.kind === 'circle' ? view.peekNode.id : null);
	$effect(() => {
		const circleId = peekCircleId;
		void dispatch({ type: 'circlePeeked', circleId });
		if (circleId === null) return;
		void source.neighborhood(circleId).then((hood) => {
			if (hood) void dispatch({ type: 'circleRolesArrived', circleId, options: circleRoles(hood) });
		});
	});
	/** The snapshot the model on screen was built from; a different one means resync. */
	let synced = untrack(() => graph);

	// Follows a new snapshot after a save without a reload, keeping what was expanded (docs/dev/05 §5.5).
	$effect(() => {
		const next = graph;
		// A plain variable: reading it must not make the effect depend on it, or it would re-run forever.
		if (next === synced) return;
		synced = next;
		void resync();
	});

	async function resync() {
		if (!centerId) return;
		void dispatch({ type: 'snapshotChanged' });
		const nodeIds = await explored.rebuild(centerId);
		void dispatch({ type: 'rebuilt', nodeIds });
	}

	// A newcomer to a group needs the map settled afresh, since a group's members must stand together (docs/dev/02 §2.7).
	let placedInGroups = new Map<string, string>();
	/** Set when joining a group settled the map, so an arrangement asked for then is not run twice. */
	let settledForGroups = false;
	/** Who the canvas held when it last took the map in, so the tree knows when somebody came. */
	let onCanvas = new Set<string>();
	// Push the full (expanded) element set to the renderer whenever the model grows.
	$effect(() => {
		const els = view.elements();
		const groupOf = view.grouping?.groupOf ?? new Map<string, string>();
		const arranged = arrangedBy;
		if (!ready || !controller) return;
		const nodeIds = new Set(els.filter((e) => e.group === 'nodes').map((e) => e.data.id as string));
		// A slot is nobody arriving: it relays the tree but leaves the selection.
		const people = new Set([...nodeIds].filter((id) => !isParentSlot(id)));
		const arrival = treeRelaidFor(arranged, onCanvas, people);
		const slotsCame = [...nodeIds].some((id) => isParentSlot(id) && !onCanvas.has(id));
		onCanvas = nodeIds;
		controller.setGraph(els, { arrangedNext: arrival || slotsCame });
		const joined = [...groupOf].some(([id, group]) => placedInGroups.get(id) !== group);
		placedInGroups = groupOf;
		if (joined || slotsCame) settledForGroups = true;
		if (arrival) void dispatch({ type: 'treeRelaid' });
		if (joined || arrival || slotsCame) untrack(() => arrangeNow(arrangedBy));
	});
	// Apply filtering as show/hide (no re-layout).
	$effect(() => {
		const { nodes, edges } = view.shownIds();
		if (!ready || !controller) return;
		controller.setVisible(nodes, edges);
	});
	// A group dissolved, or grouping switched off, takes its selection with it.
	$effect(() => {
		const groupIds = new Set(view.grouping?.groups.map((g) => g.id));
		void dispatch({ type: 'groupsDrawn', groupIds });
	});
	// Selection / path highlighting.
	$effect(() => {
		if (!ready || !controller) return;
		if (path) controller.highlightPath(path.nodeIds);
		else controller.highlightNeighborhood(selected);
	});
	// Naming every line is a re-style, not a re-layout.
	$effect(() => {
		const sheet = stylesheet();
		const growNames = !view.rolesInstead;
		if (!ready || !controller) return;
		controller.setStylesheet(sheet, { growNames });
	});

	const onTapNode = (id: string) =>
		isParentSlot(id)
			? openSlot(id)
			: dispatch({
					type: 'tapped',
					id,
					isGroup: view.grouping?.groups.some((g) => g.id === id) ?? false
				});

	// Full screen is left first, or the form would open under the map (docs/dev/02 §2.7).
	async function openSlot(id: string) {
		const slot = view.slots.find((s) => s.id === id);
		if (!slot) return;
		if (screen.on) await screen.toggle();
		await goto(addParentPath(slot.childId));
	}
	const onTapBackground = () => dispatch({ type: 'tappedBackground' });

	async function expand(id: string) {
		// Past the embedded map's last ring the reader goes to the explorer route (docs/dev/02 §2.7).
		if (centerId !== null && !canExpand(view.rings, id, maxRings)) return;
		// Until the circle's roles have arrived there is nothing to narrow by: open it whole.
		const narrowed = peekCircleId === id && roleOptions.length > 0;
		await explored.expand(
			id,
			narrowed
				? { chosen: new Set(chosenRoles), all: new Set(roleOptions.map((o) => o.role)) }
				: undefined
		);
	}

	async function reveal(id: string) {
		await explored.reveal(id);
		void dispatch({ type: 'found', id });
		controller?.focus(id);
	}

	// Placed by the unfiltered links, a filter only hides lines; each plus then stands over its child.
	const treeLayout = (canvas: ExplorerController) => {
		const laid = familyTreeLayout(
			view.drawnVisible,
			measuredOn(canvas, { badge: false }),
			treeOrders,
			view.drawn.edges
		);
		const slots = slotPlaces(view.slots, laid.positions, (id) => canvas.discOf(id));
		return { ...laid, positions: new Map([...laid.positions, ...slots]) };
	};

	/** A drop in the tree snaps the person into their row, and the tree is laid out around it. */
	function onDropNode(id: string, at: { x: number }) {
		const canvas = controller;
		if (!canvas || arrangedBy !== 'tree') return;
		const laid = treeLayout(canvas);
		const next = ordersAfterDrop(laid.rows, laid.positions, id, at.x, treeOrders);
		if (next) {
			treeOrders = next;
			stores.treeOrders?.save(treeKey, next);
		}
		arrangeNow('tree');
	}

	// A filtered-out node has nothing to measure and gets the usual room; the tree leaves the badge out.
	const measuredOn = (canvas: ExplorerController, options?: { badge: boolean }) => (id: string) => {
		const size = canvas.sizeOf(id, options);
		return size.width > 0 ? size : DEFAULT_NODE_SIZE;
	};

	function arrangeNow(key: ArrangementKey) {
		const canvas = controller;
		if (!canvas) return;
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

	// The one place a stylesheet is built, so re-theming never drops the label toggle.
	function stylesheet() {
		return buildStylesheet(paletteFromDom(), {
			edgeLabels: view.labelsFit,
			reducedMotion,
			familyTree: view.rolesInstead
		});
	}

	function retheme() {
		controller?.setStylesheet(stylesheet(), { growNames: !view.rolesInstead });
	}

	let stopWatchingTheme: (() => void) | null = null;
	// Mounting awaits the engine, so a page left meanwhile must not get a live Cytoscape instance built for nothing.
	let disposed = false;

	// Framing keeps the wrapping toolbar's measured strip free.
	let toolbar = $state<HTMLDivElement>();
	let toolbarHeight = $state(0);
	const toolbarBottom = () => (toolbar ? toolbar.offsetTop + toolbarHeight : 0);
	$effect(() => {
		const inset = toolbarBottom();
		if (!ready || !controller) return;
		controller.setTopInset(inset);
	});
	/** Screen pixels a peek panel beside the map covers at its right. */
	let coveredRight = $state(0);
	/** Who of the family tree stands off screen, as the canvas last told it. */
	let outside = $state<Outside>({ left: 0, right: 0 });
	// The next framing keeps clear of the peek panel, read from the layout so a sliding panel counts where it will stand.
	const peekOpen = $derived((view.peekNode !== null || view.peekGroup !== null) && !pathMode);
	$effect(() => {
		const open = peekOpen;
		if (!ready || !controller) return;
		void tick().then(() => {
			const panel = open ? frame.querySelector<HTMLElement>('aside') : null;
			if (!panel) {
				coveredRight = 0;
				controller?.setCovered({ right: 0, bottom: 0 });
				return;
			}
			const beside = panel.offsetLeft > frame.clientWidth / 2;
			coveredRight = beside ? frame.clientWidth - panel.offsetLeft : 0;
			controller?.setCovered(
				beside
					? { right: coveredRight, bottom: 0 }
					: { right: 0, bottom: frame.clientHeight - panel.offsetTop }
			);
		});
	});

	const screen = frameFullscreen(() => frame);
	const overlay = $derived(screen.on && screen.usesCss);
	// Leaving full screen is told to the page; the canvas reframes after the resize unless the reader moved the view (docs/dev/05 §5.8).
	$effect(() => {
		void dispatch({ type: 'screen', on: screen.on, canvasReady: ready && controller !== null });
	});

	onMount(async () => {
		// Before anything is awaited: a browser grants full screen only close to the tap.
		if (startFullscreen) void screen.toggle();
		// Build the initial ego view around the centre from the in-memory snapshot.
		if (centerId) await explored.open(centerId);

		// Traced before the canvas is built, so the first layout shows the chain rather than a jump (docs/dev/05 §5.5).
		if (centerId && tracePathTo) {
			const found = await findConnectionPath(pathSource, centerId, tracePathTo);
			if (found) explored.merge(found.model);
			void dispatch({ type: 'tracedOnOpen', path: found });
		}

		if (disposed) return;

		const loaded = loadKeptPreferences(() => localStorage, window.innerWidth);
		stores = loaded.stores;
		treeOrders = stores.treeOrders?.load(treeKey) ?? [];
		const kept = loaded.kept;
		void dispatch({ type: 'preferencesLoaded', kept });

		// Bound by the canvas as it mounts, which is before this runs.
		if (!container) throw new Error('The graph canvas has no element to draw into.');
		const explorer = await createExplorer({
			container,
			elements: view.elements(),
			stylesheet: stylesheet(),
			reducedMotion,
			topInset: toolbarBottom(),
			spacing: spacingFor(density),
			onTapNode,
			onTapBackground,
			onDropNode,
			onOutside: (next) => (outside = next)
		});
		if (disposed) {
			explorer.destroy();
			return;
		}
		controller = explorer;
		placedInGroups = view.grouping?.groupOf ?? new Map();
		onCanvas = new Set(
			view
				.elements()
				.filter((e) => e.group === 'nodes')
				.map((e) => e.data.id as string)
		);
		const shown = view.shownIds();
		controller.setVisible(shown.nodes, shown.edges);
		controller.highlightNeighborhood(selected);
		ready = true;
		onReady?.();

		stopWatchingTheme = watchTheme(retheme);
	});

	onDestroy(() => {
		disposed = true;
		stopWatchingTheme?.();
		controller?.destroy();
	});
</script>

<div
	bind:this={frame}
	class="h-full w-full overflow-hidden bg-bg"
	class:relative={!overlay}
	class:fixed={overlay}
	class:inset-0={overlay}
	class:z-50={overlay}
	data-testid="graph-frame"
>
	<GraphCanvas
		bind:container
		{ready}
		{selected}
		{centerId}
		grouping={view.grouping}
		groupLabel={view.groupLabel}
		nameOf={view.canvasNameOf}
		hidden={view.hidden}
		positions={() => controller?.positions() ?? new Map()}
		markCursor={(id) => controller?.markCursor(id)}
		onActivate={onTapNode}
		onClear={() => dispatch({ type: 'cleared' })}
		clearable={escapeLetsGo(ui)}
	/>

	{#if ready && arrangedBy === 'tree'}
		<GraphOffScreen
			{outside}
			top={toolbarBottom() + 12}
			right={coveredRight}
			onStep={(side) => controller?.stepToward(side)}
		/>
	{/if}

	<!-- Out of the way while a peek panel is open. -->
	{#if ready && view.lonelyCentre && !selected}
		<GraphAlone centre={view.lonelyCentre} />
	{/if}

	<GraphToolbar
		bind:element={toolbar}
		bind:height={toolbarHeight}
		{graph}
		{compact}
		{ui}
		{view}
		{openingFilters}
		{peekOpen}
		{screen}
		{onShrink}
		onReveal={reveal}
		onExport={() => (exporting = true)}
		{dispatch}
	/>

	<GraphPeek
		{ui}
		{view}
		nodes={explored.model.nodes}
		{compact}
		onExpand={expand}
		{fullGraphHref}
		{dispatch}
	/>

	<!-- Mounted only while asked for, so no preview is drawn behind a closed dialog. -->
	{#if exporting}
		<GraphExportDialog
			bind:open={exporting}
			defaultTitle={view.exportTitle}
			privateCount={view.privateCount}
			sceneFor={(choices) => ({ ...view.exportSceneFor(choices), orders: treeOrders })}
			edgeLabels={view.labelsFit}
			outsideFamily={t('graph.tree.outsideFamily')}
		/>
	{/if}
</div>
