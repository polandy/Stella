<script lang="ts">
	import { onDestroy, onMount, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { addParentPath } from '#lib/people/sections.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import {
		escapeLetsGo,
		explorerAfter,
		explorerAtOpen,
		type ExplorerEvent
	} from '#lib/graph/explorer-state.js';
	import { createExplorer, type ExplorerController } from '#lib/graph/cytoscape/explorer.js';
	import GraphOffScreen from './GraphOffScreen.svelte';
	import { findConnectionPath } from '#lib/graph/model/connection-path.js';
	import { circleRoles } from '#lib/graph/model/ego-network.js';
	import { withoutDerivedLinks } from '#lib/graph/model/graph-model.js';
	import { inMemoryGraphSource } from '#lib/graph/model/in-memory-source.js';
	import { isParentSlot } from '#lib/graph/model/missing-parents.js';
	import { openingFilterKeys } from '#lib/graph/model/view-filters.js';
	import { spacingFor } from '#lib/graph/layout/density.js';
	import type { GraphExplorerProps as Props } from './explorer-props';
	import { explorerArrangement } from './explorer-arrangement';
	import { explorerCommands } from './explorer-commands';
	import { explorerFraming } from './explorer-framing.svelte';
	import { explorerSync } from './explorer-sync.svelte';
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
	const treeKey = untrack(() => centerId ?? '');
	const arrangement = explorerArrangement(
		{
			controller: () => controller,
			view: () => view,
			arrangedBy: () => arrangedBy,
			centerId: () => centerId,
			stores: () => stores,
			treeKey
		},
		t
	);
	const { arrangeNow, onDropNode } = arrangement;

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

	const sync = explorerSync({
		controller: () => controller,
		ready: () => ready,
		view: () => view,
		arrangedBy: () => arrangedBy,
		selected: () => selected,
		path: () => path,
		dispatch,
		arrangeNow,
		reducedMotion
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

	const { expand, reveal, carryOut } = explorerCommands({
		explored,
		view: () => view,
		controller: () => controller,
		stores: () => stores,
		pathSource: () => pathSource,
		dispatch,
		arrangeNow,
		sync,
		centerId: () => centerId,
		maxRings: () => maxRings,
		peekedCircle: () => ({ id: peekCircleId, options: roleOptions, chosen: chosenRoles }),
		onFullscreenExit: () => onFullscreenExit?.()
	});

	let stopWatchingTheme: (() => void) | null = null;
	// Mounting awaits the engine, so a page left meanwhile must not get a live Cytoscape instance built for nothing.
	let disposed = false;

	const peekOpen = $derived((view.peekNode !== null || view.peekGroup !== null) && !pathMode);
	const framing = explorerFraming({
		frame: () => frame,
		controller: () => controller,
		ready: () => ready,
		peekOpen: () => peekOpen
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
		arrangement.keepOrders(stores.treeOrders?.load(treeKey) ?? []);
		const kept = loaded.kept;
		void dispatch({ type: 'preferencesLoaded', kept });

		// Bound by the canvas as it mounts, which is before this runs.
		if (!container) throw new Error('The graph canvas has no element to draw into.');
		const explorer = await createExplorer({
			container,
			elements: view.elements(),
			stylesheet: sync.stylesheet(),
			reducedMotion,
			topInset: framing.toolbarBottom(),
			spacing: spacingFor(density),
			onTapNode,
			onTapBackground,
			onDropNode,
			onOutside: (next) => (framing.outside = next)
		});
		if (disposed) {
			explorer.destroy();
			return;
		}
		controller = explorer;
		sync.seed();
		const shown = view.shownIds();
		controller.setVisible(shown.nodes, shown.edges);
		controller.highlightNeighborhood(selected);
		ready = true;
		onReady?.();

		stopWatchingTheme = watchTheme(sync.retheme);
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
			outside={framing.outside}
			top={framing.toolbarBottom() + 12}
			right={framing.coveredRight}
			onStep={(side) => controller?.stepToward(side)}
		/>
	{/if}

	<!-- Out of the way while a peek panel is open. -->
	{#if ready && view.lonelyCentre && !selected}
		<GraphAlone centre={view.lonelyCentre} />
	{/if}

	<GraphToolbar
		bind:element={framing.toolbar}
		bind:height={framing.toolbarHeight}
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
			sceneFor={(choices) => ({ ...view.exportSceneFor(choices), orders: arrangement.treeOrders })}
			edgeLabels={view.labelsFit}
			outsideFamily={t('graph.tree.outsideFamily')}
		/>
	{/if}
</div>
