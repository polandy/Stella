<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import { browser } from '$app/env';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import PeopleViewTabs from '#lib/components/people/PeopleViewTabs.svelte';
	import PersonSearchSelect from '#lib/components/people/PersonSearchSelect.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import GraphExplorer from '#lib/components/graph/GraphExplorer.svelte';
	import PhoneFamilyTree from '#lib/components/graph/PhoneFamilyTree.svelte';
	import { phoneTree } from '#lib/graph/phone-tree.js';
	import { showsTree } from '#lib/graph/phone-view.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const t = useTranslate();

	const phone = new MediaQuery('(width < 48rem)');
	const full = $derived(page.url.searchParams.get('full') === '1');
	/** Null for a circle as centre, and with nobody to centre on. */
	const tree = $derived(data.centerId ? phoneTree(data.graph, data.centerId) : null);
	// The server knows no width: it draws both and CSS shows one; the browser then keeps that one.
	const treeFits = $derived(
		showsTree({ phone: true, full, pathTo: data.pathTo, centreIsPerson: tree !== null })
	);
	const drawsTree = $derived(
		showsTree({
			phone: !browser || phone.current,
			full,
			pathTo: data.pathTo,
			centreIsPerson: tree !== null
		})
	);
	const pickable = $derived(
		data.graph.nodes
			.filter((n) => n.kind === 'person')
			.map((p) => ({
				id: p.id,
				displayName: p.label,
				firstName: null,
				lastName: null,
				nickname: null,
				description: null,
				avatarPhotoId: p.avatarPhotoId ?? null
			}))
	);
</script>

<svelte:head>
	<title>{t('graph.title')}</title>
</svelte:head>

<main class="flex h-full flex-col">
	<!-- The canvas is the page, so the heading is for screen readers; the sidebar says where you are. -->
	<h1 class="sr-only">{t('nav.graph')}</h1>
	<div
		data-testid="graph-hint-bar"
		class="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-4 py-2 text-sm sm:px-6 sm:py-3"
	>
		<PeopleViewTabs chosen="map" />
		{#if data.cameFrom}
			<!-- Back to the page this centre was opened from — a profile or a circle (docs/dev/05 §5.5). -->
			<a
				href={data.cameFrom.href}
				class="inline-flex items-center gap-1 font-medium text-link hover:underline"
			>
				<Icon name="back" size={14} />{data.cameFrom.kind === 'circle'
					? t('graph.backToCircle', { name: data.cameFrom.name })
					: t('graph.backToPerson', { name: data.cameFrom.name })}
			</a>
		{/if}
		{#if full && tree}
			<a
				href="/graph?center={data.centerId}"
				class="tap-target inline-flex items-center gap-1 font-medium text-link hover:underline md:hidden"
			>
				<Icon name="back" size={14} />{t('graph.tree.back')}
			</a>
		{/if}
		<p class="hidden text-fg-subtle {treeFits ? 'md:block' : 'sm:block'}">{t('graph.hint')}</p>
	</div>

	<!-- `min-h-0`: otherwise the flex item keeps Cytoscape's pixel height as its minimum, and the map stays screen-tall after full screen. -->
	<div
		id="people-view-panel"
		role="tabpanel"
		aria-labelledby="people-view-map"
		class="relative min-h-0 flex-1"
	>
		{#if drawsTree && tree && data.centerId}
			<div class="h-full overflow-y-auto md:hidden">
				{#key data.centerId}
					<PhoneFamilyTree
						graph={data.graph}
						{tree}
						centerId={data.centerId}
						mine={data.centreIsSelf}
					>
						{#snippet picker(id, close)}
							<PersonSearchSelect
								{id}
								name="center"
								people={pickable}
								placeholder={t('graph.findPlaceholder')}
								onPick={(person) => {
									close();
									void goto(`/graph?center=${person.id}`);
								}}
							/>
						{/snippet}
					</PhoneFamilyTree>
				{/key}
			</div>
		{/if}
		{#if !browser || !drawsTree}
			<div class="h-full" class:max-md:hidden={treeFits} data-testid="graph-explorer">
				{#if data.centerId}
					<!-- Keyed on both ends, so a change of only the far end still rebuilds the canvas. -->
					{#key `${data.centerId}:${data.pathTo}`}
						<GraphExplorer
							graph={data.graph}
							centerId={data.centerId}
							tracePathTo={data.pathTo}
							mayAddParents={data.mayAddRelationships}
						/>
					{/key}
				{:else}
					<div class="grid h-full place-items-center p-6">
						<div class="w-full max-w-sm">
							<EmptyState icon="graph" title={t('graph.empty.title')} hint={t('graph.empty.hint')}>
								<Button variant="primary" icon="add" href="/contacts/new">
									{t('nav.addPerson')}
								</Button>
							</EmptyState>
						</div>
					</div>
				{/if}
			</div>
		{/if}
	</div>
</main>
