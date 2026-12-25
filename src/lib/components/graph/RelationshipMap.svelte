<script lang="ts">
	import { onMount, tick, type Component } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { prefersReducedMotion } from 'svelte/motion';
	import { scrollBehavior } from '#lib/motion/motion.js';
	import EgoGraph from '#lib/components/graph/EgoGraph.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import { dismissesFullscreenOnDrag } from '#lib/ui/fullscreen.js';
	import {
		PHONE_MAP_AT_REST,
		mapLayers,
		phoneMapAfter,
		type PhoneMapStep
	} from '#lib/graph/phone-map.js';
	import { PERSON_MAP_RINGS } from '#lib/graph/model/person-map.js';
	import type { GraphModel } from '#lib/graph/model/types.js';

	// The person page's map (docs/dev/05 §5.5): the server's SVG shows first and stays the fallback until the engine arrives; *Enlarge map* grows it in the card, *Full screen* opens it; `mapViewAfter` decides.
	interface Props {
		centerId: string;
		centerName: string;
		/** The person's own face, for the SVG that is drawn before the engine arrives. */
		centerPhotoId: string | null;
		/** This person's slice of the visible graph, cut by `personMap` on the server. */
		graph: GraphModel;
		/** The same relationships as the plain SVG draws them, for the first paint. */
		nodes: {
			id: string;
			name: string;
			firstName: string;
			category: string;
			avatarPhotoId: string | null;
			/** Joined to the centre by former links alone: the preview dashes their line. */
			former?: boolean;
			deceased: boolean;
		}[];
		/** Where a node at the edge of the map leads, when the reader wants to go further. */
		fullGraphHref: (nodeId: string) => string;
		/** The reader may add a relationship here: the family tree offers missing parents. */
		mayAddParents?: boolean;
	}
	let {
		centerId,
		centerName,
		centerPhotoId,
		graph,
		nodes,
		fullGraphHref,
		mayAddParents = false
	}: Props = $props();

	const t = useTranslate();

	let Explorer = $state<Component<{
		graph: GraphModel;
		centerId: string | null;
		compact?: boolean;
		maxRings?: number;
		fullGraphHref?: (nodeId: string) => string;
		mayAddParents?: boolean;
		startFullscreen?: boolean;
		onFullscreenExit?: () => void;
		onShrink?: () => void;
		onReady?: () => void;
	}> | null>(null);

	/** Below `sm` (Tailwind's breakpoint, docs/dev/05 §5.4) the enlarged map is about a screen tall. */
	const phone = new MediaQuery('(width < 40rem)', false);
	let mapState = $state(PHONE_MAP_AT_REST);
	const view = $derived(mapState.view);
	const layers = $derived(mapLayers(mapState));
	function go(step: PhoneMapStep) {
		mapState = phoneMapAfter(mapState, step);
		// Without motion there is no glide to wait for: the height is where it goes at once.
		if (prefersReducedMotion.current && step !== 'drawn')
			mapState = phoneMapAfter(mapState, 'settled');
		void handFocusOver();
	}
	/** *Enlarge map* was pressed and the cursor goes to *Shrink map* once the live map shows. */
	let focusFollows = false;
	async function handFocusOver() {
		if (!focusFollows || !mapLayers(mapState).explorerShown) return;
		focusFollows = false;
		await tick();
		// The button is the explorer's own (its toolbar), so it is found rather than bound.
		frame?.querySelector<HTMLButtonElement>('[data-map-shrink]')?.focus({ preventScroll: true });
	}
	let enlargeButton = $state<HTMLButtonElement>();
	/** The disc an icon on the preview sits on, so it reads over the drawing in either theme. */
	const MAP_ICON_DISC = 'grid size-8 place-items-center rounded-full bg-card text-fg shadow-card';
	/** A phone's enlarged map leaves a strip of page to scroll by, as the canvas takes a swipe as a pan; mounted at the final height so it is framed once. */
	const ENLARGED_HEIGHT = 'h-[max(20rem,calc(100dvh-12.75rem))] sm:h-96';
	/** The preview's height: the phone's 9.5 rem named ring, a wider card's 7.5 rem strip. */
	const PREVIEW_HEIGHT = 'h-38 sm:h-30';
	let frame = $state<HTMLDivElement>();
	const scrolling = () => scrollBehavior(prefersReducedMotion.current);

	// Only the frame's own height counts: inner fades end too, and a reversed glide cancels without arriving.
	function arrived(event: TransitionEvent) {
		if (event.target !== frame || event.propertyName !== 'height') return;
		go('settled');
		if (view === 'enlarged') frame?.scrollIntoView({ block: grownBlock(), behavior: scrolling() });
		else enlargeButton?.scrollIntoView({ block: 'nearest', behavior: scrolling() });
	}
	const grownBlock = (): ScrollLogicalPosition => (phone.current ? 'start' : 'nearest');

	function openFullscreen(event: MouseEvent) {
		// A modified click means "elsewhere" — a new tab — which the link already does.
		if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
		if (!Explorer || !(document.fullscreenEnabled || dismissesFullscreenOnDrag(navigator))) return;
		event.preventDefault();
		go('openFullscreen');
	}

	// Focus goes with the map: to *Shrink map* once grown, back to *Enlarge map* as it shrinks.
	async function enlarge() {
		// Until the live map shows, the cursor stays on this button, which is still there.
		focusFollows = true;
		go('enlarge');
		await tick();
		// The frame's top stays put while it grows, so the page can glide there alongside it.
		if (phone.current) frame?.scrollIntoView({ block: 'start', behavior: scrolling() });
	}
	async function shrink() {
		focusFollows = false;
		go('shrink');
		await tick();
		// The card's top holds still while the frame shrinks under it; nothing to scroll yet.
		enlargeButton?.focus({ preventScroll: true });
	}

	onMount(async () => {
		// A person with no links has nothing for an interactive canvas to show.
		if (nodes.length === 0) return;
		const module = await import('./GraphExplorer.svelte');
		Explorer = module.default;
	});
</script>

{#if Explorer && view === 'fullscreen'}
	<div
		class="h-[24rem] overflow-hidden rounded-app border border-border"
		role="group"
		aria-label={t('graph.onPerson.label', { name: centerName })}
	>
		<Explorer
			{graph}
			{centerId}
			compact
			maxRings={PERSON_MAP_RINGS}
			{fullGraphHref}
			{mayAddParents}
			startFullscreen={view === 'fullscreen'}
			onFullscreenExit={() => go('leftFullscreen')}
		/>
	</div>
{:else}
	<!-- `box-content`, so the live map fills the frame exactly; one overflowing by its border would pass for the page's scroller and full screen on touch would lock it. -->
	<div
		bind:this={frame}
		class="relative box-content scroll-mt-2 overflow-hidden rounded-app border border-border bg-bg-sunken transition-[height] duration-(--motion-expand) ease-standard {layers.tall
			? ENLARGED_HEIGHT
			: PREVIEW_HEIGHT}"
		style:contain={mapState.settled ? undefined : 'layout'}
		ontransitionend={arrived}
		data-testid="person-map-preview"
	>
		{#if Explorer && layers.explorerMounted}
			<div
				class="absolute inset-x-0 top-0 transition-opacity duration-(--motion-fade) ease-standard {ENLARGED_HEIGHT}"
				class:opacity-0={!layers.explorerShown}
				class:pointer-events-none={!layers.explorerShown}
				inert={!layers.tall}
				role="group"
				aria-label={t('graph.onPerson.label', { name: centerName })}
				data-testid="person-map-enlarged"
			>
				<Explorer
					{graph}
					{centerId}
					compact
					maxRings={PERSON_MAP_RINGS}
					{fullGraphHref}
					{mayAddParents}
					onShrink={shrink}
					onReady={() => go('drawn')}
				/>
			</div>
		{/if}
		<!-- The whole picture enlarges it once the engine is here; each icon is a 44 px target around a smaller disc. -->
		<div
			class="absolute inset-0 bg-bg-sunken transition-opacity duration-(--motion-fade) ease-standard"
			class:opacity-0={!layers.previewShown}
			class:pointer-events-none={!layers.previewControlsShown}
			inert={!layers.previewShown}
		>
			<button
				bind:this={enlargeButton}
				type="button"
				onclick={enlarge}
				disabled={!Explorer}
				aria-label={t('graph.onPerson.enlarge')}
				title={t('graph.onPerson.enlarge')}
				class="flex size-full items-center text-left"
			>
				<!-- Both drawn by the server; the width picks one. -->
				<!-- The ring centred in the room left of the icons, stacked on a phone, so no name
				     runs under them. -->
				<span class="relative block h-38 w-full overflow-hidden sm:hidden">
					<span class="absolute inset-y-0 right-11 left-0">
						<EgoGraph {centerId} {centerName} {centerPhotoId} {nodes} variant="ring" />
					</span>
				</span>
				<span class="relative block h-30 w-full overflow-hidden max-sm:hidden">
					<EgoGraph {centerId} {centerName} {centerPhotoId} {nodes} variant="strip" />
				</span>
			</button>
			<div
				class="pointer-events-none absolute right-1 bottom-1 flex transition-opacity duration-(--motion-fade) ease-standard max-sm:flex-col"
				class:opacity-0={!layers.previewControlsShown}
			>
				<span class="grid size-11 place-items-center" class:invisible={!Explorer}>
					<span class={MAP_ICON_DISC}><Icon name="enlargeMap" size={15} /></span>
				</span>
				<a
					href={fullGraphHref(centerId)}
					onclick={openFullscreen}
					aria-label={t('graph.fullscreen.enter')}
					title={t('graph.fullscreen.enter')}
					class="grid size-11 place-items-center"
					class:pointer-events-auto={layers.previewControlsShown}
				>
					<span class={MAP_ICON_DISC}><Icon name="enterFullscreen" size={15} /></span>
				</a>
			</div>
		</div>
	</div>
{/if}
