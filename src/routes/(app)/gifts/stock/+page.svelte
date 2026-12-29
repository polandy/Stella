<script lang="ts">
	import GiftListTabs from '#lib/components/gifts/GiftListTabs.svelte';
	import StockAssignSheet from '#lib/components/gifts/StockAssignSheet.svelte';
	import StockCard from '#lib/components/gifts/StockCard.svelte';
	import StockNameLine from '#lib/components/gifts/StockNameLine.svelte';
	import StockSuggestSheet from '#lib/components/gifts/StockSuggestSheet.svelte';
	import StockSheet from '#lib/components/gifts/StockSheet.svelte';
	import type { StockFormItem } from '#lib/components/gifts/stock-command.js';
	import KeptItem from '#lib/components/pwa/KeptItem.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import type { StockOccasion } from '#lib/gifts/stock-assign.js';
	import { placeFilter, shelves, withoutName } from '#lib/gifts/stock.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { isKept, type KeptOf } from '#lib/pwa/outbox.js';
	import { outbox } from '#lib/pwa/outbox.svelte.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { removalKey } from '#lib/undo/keys.js';
	import { onMount, untrack } from 'svelte';
	import type { ActionData, PageData } from './$types';

	// The household's gift stock (docs/dev/02 §2.25.17): what is bought ahead and how much of it is still free; an item on its way out is gone while its undo window is open.
	let { data, form }: { data: PageData; form: ActionData } = $props();

	const t = useI18n().t;
	const removals = useRemovals();

	const items = $derived(
		data.items.filter((item) => !removals.isPending(removalKey('stock', item.id)))
	);
	const places = $derived(placeFilter(items));
	let place = $state<string | null>(null);
	const chosenPlace = $derived(place !== null && places.includes(place) ? place : null);
	const shelf = $derived(shelves(items, chosenPlace));
	let showGiven = $state(false);

	/** Items added here while Stella was out of reach (docs/dev/02 §2.18), and pictures still on their way, until they are sent. */
	const kept = $derived(
		outbox.mine.filter(
			(entry): entry is KeptOf<'stock.add' | 'stock.pictureFor'> =>
				isKept(entry, 'stock.add') || isKept(entry, 'stock.pictureFor')
		)
	);

	// `?add` (the palette's *Add to stock*) opens the form at once.
	let sheetOpen = $state(untrack(() => data.adding));
	let editing = $state<StockFormItem | null>(null);
	function add() {
		editing = null;
		sheetOpen = true;
	}
	function edit(item: StockFormItem) {
		editing = item;
		sheetOpen = true;
	}

	// *Assign…* opens one sheet for the item it was tapped on.
	let assigningId = $state<string | null>(null);
	let assignOpen = $state(false);
	const assigning = $derived(items.find((item) => item.id === assigningId) ?? null);
	let assignPreset = $state<{ contactId: string; occasion: StockOccasion } | null>(null);
	function assign(id: string, preset: typeof assignPreset = null) {
		assigningId = id;
		assignPreset = preset;
		assignOpen = true;
	}
	const assignError = $derived(
		form && 'stockAssignError' in form && form.stockAssignError?.stockItemId === assigningId
			? form.stockAssignError.message
			: null
	);
	$effect(() => {
		if (assignError) assignOpen = true;
	});

	// *Who could this suit?* stays open under *Assign…*, so a member can step back to the other suggestions.
	let suggestingId = $state<string | null>(null);
	const suggesting = $derived(
		items.find((item) => item.id === suggestingId && item.free > 0) ?? null
	);
	let online = $state(true);
	const watch = () => (online = navigator.onLine);
	onMount(watch);

	const itemError = (id: string) =>
		form && 'stockError' in form && form.stockError?.stockItemId === id
			? form.stockError.message
			: null;
	const sheetError = $derived(
		form && 'stockAddError' in form && !editing
			? (form.stockAddError ?? null)
			: form && 'stockError' in form && editing && form.stockError?.stockItemId === editing.id
				? form.stockError.message
				: null
	);
	// A refused form stays open with its reason.
	$effect(() => {
		if (sheetError) sheetOpen = true;
	});
</script>

<svelte:window ononline={watch} onoffline={watch} />
<svelte:head><title>{t('common.pageTitle', { page: t('gifts.stock.title') })}</title></svelte:head>

<main class="mx-auto flex w-full max-w-reading flex-col gap-4 px-4 py-6 pb-28 md:px-6 md:py-10">
	<header class="flex flex-col gap-1">
		<div class="flex items-start gap-2">
			<h1 class="flex flex-1 flex-wrap items-baseline gap-x-2 text-2xl font-semibold text-fg">
				{t('gifts.stock.title')}
				{#if data.stockFree > 0}
					<span class="text-sm font-normal text-fg-muted" data-testid="stock-with-free">
						{t('gifts.stock.withFree', { count: data.stockFree })}
					</span>
				{/if}
			</h1>
			<!-- A wrapper hides it on a phone: the button's own display would win over a class on it. -->
			<div class="hidden md:block">
				<Button
					variant="primary"
					size="sm"
					type="button"
					icon="add"
					onclick={add}
					data-testid="stock-add"
				>
					{t('gifts.stock.add')}
				</Button>
			</div>
		</div>
		<p class="text-sm text-fg-muted">{t('gifts.stock.intro')}</p>
		<GiftListTabs chosen="stock" stockFree={data.stockFree} />
	</header>

	<div
		id="gift-list-panel"
		role="tabpanel"
		aria-labelledby="gift-list-view-stock"
		class="flex flex-col gap-4"
	>
		<StockNameLine count={items.filter(withoutName).length} canLookUp={data.canLookUp} />

		{#if places.length > 0}
			<div
				class="flex flex-wrap gap-1.5"
				role="group"
				aria-label={t('gifts.stock.places')}
				data-testid="stock-place-filter"
			>
				{#each [null, ...places] as which (which ?? '')}
					<button
						type="button"
						class="rounded-full border border-border bg-bg px-3 py-1 text-[0.8125rem] text-fg-muted aria-pressed:border-primary aria-pressed:bg-primary-soft aria-pressed:font-medium aria-pressed:text-primary"
						aria-pressed={chosenPlace === which}
						onclick={() => (place = which)}
					>
						{which ?? t('gifts.stock.allPlaces')}
					</button>
				{/each}
			</div>
		{/if}

		{#if kept.length > 0}
			<ul class="flex flex-col gap-2" data-testid="kept-stock">
				{#each kept as entry (entry.command.id)}
					<li>
						<KeptItem item={entry}>
							<p class="mt-1 text-fg">
								{isKept(entry, 'stock.add') ? entry.command.payload.title : entry.about}
							</p>
						</KeptItem>
					</li>
				{/each}
			</ul>
		{/if}

		{#if shelf.open.length > 0}
			<div class="grid gap-3 md:grid-cols-2" data-testid="stock-list">
				{#each shelf.open as item (item.id)}
					<StockCard
						{item}
						viewerId={data.viewerId}
						error={itemError(item.id)}
						onEdit={() => edit(item)}
						onAssign={() => assign(item.id)}
						onSuggest={data.assistant ? () => (suggestingId = item.id) : null}
						{online}
					/>
				{/each}
			</div>
		{:else if kept.length === 0 && shelf.givenAway.length === 0}
			<EmptyState icon="stored" title={t('gifts.stock.empty')} hint={t('gifts.stock.emptyHint')}>
				<Button variant="primary" size="sm" type="button" icon="add" onclick={add}>
					{t('gifts.stock.add')}
				</Button>
			</EmptyState>
		{/if}

		{#if shelf.givenAway.length > 0}
			<button
				type="button"
				class="mt-2 inline-flex items-center gap-1 self-start text-xs font-semibold tracking-wide text-fg-subtle uppercase hover:text-fg"
				aria-expanded={showGiven}
				onclick={() => (showGiven = !showGiven)}
				data-testid="stock-given-away"
			>
				<Icon name={showGiven ? 'collapse' : 'expand'} size={12} />{t('gifts.stock.givenAway', {
					count: shelf.givenAway.length
				})}
			</button>
			{#if showGiven}
				<div class="grid gap-3 md:grid-cols-2">
					{#each shelf.givenAway as item (item.id)}
						<StockCard
							{item}
							viewerId={data.viewerId}
							error={itemError(item.id)}
							onEdit={() => edit(item)}
							onAssign={() => assign(item.id)}
						/>
					{/each}
				</div>
			{/if}
		{/if}
	</div>
</main>

<!-- On a phone the add button floats above the tab bar, where a thumb reaches it. -->
<div class="fixed right-4 bottom-20 z-30 md:hidden" data-toasts-above>
	<Button
		variant="primary"
		type="button"
		icon="add"
		class="rounded-full shadow-pop"
		onclick={add}
		data-testid="stock-add-fab"
	>
		{t('gifts.list.view.stock')}
	</Button>
</div>

<StockSheet
	bind:open={sheetOpen}
	item={editing}
	stock={data.items}
	places={data.places}
	today={data.today}
	viewerId={data.viewerId}
	error={sheetError}
/>

{#if suggesting}
	{#key suggesting.id}
		<StockSuggestSheet
			item={suggesting}
			people={data.people}
			selfContactId={data.user?.selfContactId ?? null}
			departed={data.departedIds}
			today={data.today}
			{online}
			onAssign={(preset) => assign(suggesting.id, preset)}
			onClose={() => (suggestingId = null)}
		/>
	{/key}
{/if}

<StockAssignSheet
	bind:open={assignOpen}
	item={assigning}
	people={data.people}
	household={data.householdGivers}
	selfContactId={data.user?.selfContactId ?? null}
	today={data.today}
	error={assignError}
	departed={data.departedIds}
	preset={assignPreset}
	onAssigned={() => (suggestingId = null)}
/>
