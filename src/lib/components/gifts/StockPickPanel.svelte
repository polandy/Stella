<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import { onMount } from 'svelte';
	import StockSuggestions, { type SuggestionRow } from './StockSuggestions.svelte';
	import { dayLabel } from '#lib/dates/labels.js';
	import { agesLabel } from '#lib/gifts/labels.js';
	import type { PickableItem, PickOf, StockPick } from '#lib/gifts/stock-pick.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { thumbnailUrl } from '#lib/media/urls.js';

	// *From the stock…* on a person's card (docs/dev/02 §2.25.17): the free items, those whose ages fit first; *Assign…* opens the stock's own sheet.
	interface Props {
		pick: StockPick<PickableItem>;
		onAssign: (id: string) => void;
		onClose: () => void;
		/** Whose card it is, for *Ask the assistant*; null without an assistant, or on one's own. */
		askFor?: string | null;
	}
	let { pick, onAssign, onClose, askFor = null }: Props = $props();

	const i18n = useI18n();
	const t = i18n.t;
	const uid = $props.id();

	let online = $state(true);
	const watch = () => (online = navigator.onLine);
	onMount(watch);

	const offered = $derived([...pick.fitting, ...pick.others]);
	const rowOf = ({ stockItemId }: { stockItemId: string }): SuggestionRow | null => {
		const item = offered.find((one) => one.id === stockItemId);
		return item ? { title: item.title, photoId: item.photoId } : null;
	};

	const EMPTY = {
		noStock: 'gifts.stock.empty',
		noneFree: 'gifts.stock.pick.noneFree',
		allHeld: 'gifts.stock.pick.nothingElse'
	} as const;

	const title = $derived(
		t(
			pick.next === null
				? 'gifts.stock.pick.title'
				: pick.next.occasion === 'birthday'
					? 'gifts.stock.pick.titleBirthday'
					: 'gifts.stock.pick.titleChristmas'
		)
	);

	const facts = (item: PickOf<PickableItem>) =>
		[
			t('gifts.stock.free', { count: item.free }),
			agesLabel(i18n, item) ?? t('gifts.stock.pick.anyAge'),
			item.fits ? null : t('gifts.stock.pick.outside'),
			item.storedAt,
			item.givenOn && t('gifts.stock.pick.given', { year: item.givenOn.slice(0, 4) })
		]
			.filter(Boolean)
			.join(' · ');
</script>

<svelte:window ononline={watch} onoffline={watch} />

{#snippet rows(list: PickOf<PickableItem>[], heading: string, testid: string)}
	<h4 class="mt-2 mb-1 text-xs text-fg-subtle">{heading}</h4>
	<ul class="divide-y divide-border-subtle rounded-app bg-card" data-testid={testid}>
		{#each list as item (item.id)}
			<li class="flex items-center gap-2.5 px-3 py-2">
				{#if item.photoId}
					<img
						src={thumbnailUrl(item.photoId)}
						alt=""
						class="size-9 shrink-0 rounded-control object-cover"
					/>
				{:else}
					<span
						class="grid size-9 shrink-0 place-items-center rounded-control bg-bg text-fg-subtle"
						aria-hidden="true"
					>
						<Icon name="stored" size={16} />
					</span>
				{/if}
				<div class={['min-w-0 flex-1', !item.fits && 'text-fg-muted']}>
					<p class="text-sm font-medium break-words">{item.title}</p>
					<p class="text-xs text-fg-subtle">{facts(item)}</p>
				</div>
				<Button size="sm" type="button" onclick={() => onAssign(item.id)}>
					{t('gifts.stock.assign.open')}
				</Button>
			</li>
		{/each}
	</ul>
{/snippet}

<section class="mt-2 rounded-app bg-bg p-3" aria-labelledby="{uid}-title" data-testid="stock-pick">
	<div class="flex items-start gap-2">
		<h3 id="{uid}-title" class="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 text-sm">
			<Icon name="stored" size={15} />
			<span class="font-semibold">{title}</span>
			{#if pick.next}
				<span class="text-fg-muted">· {dayLabel(i18n, pick.next.on)}</span>
			{/if}
		</h3>
		<Button
			variant="ghost"
			size="sm"
			type="button"
			icon="remove"
			label={t('common.close')}
			onclick={onClose}
		/>
	</div>
	{#if pick.fitting.length > 0}
		{@render rows(pick.fitting, t('gifts.stock.pick.fitting'), 'stock-pick-fitting')}
	{/if}
	{#if pick.others.length > 0}
		{@render rows(pick.others, t('gifts.stock.pick.others'), 'stock-pick-others')}
	{/if}
	{#if pick.empty}
		<p class="mt-2 text-sm text-fg-muted" data-testid="stock-pick-empty">
			{t(EMPTY[pick.empty])}
			<a href="/gifts/stock" class="text-link hover:underline">{t('gifts.stock.pick.toStock')}</a>
		</p>
	{/if}
	{#if askFor !== null && offered.length > 0}
		<div class="mt-2.5">
			<StockSuggestions
				about={{ contactId: askFor }}
				{online}
				hint={t('gifts.stock.suggest.readsPerson')}
				{rowOf}
				onAssign={(card) => onAssign(card.stockItemId)}
			/>
		</div>
	{/if}
	{#if pick.held.length > 0}
		<p class="mt-2 text-xs text-fg-subtle" data-testid="stock-pick-held">
			{t('gifts.stock.assign.holders', {
				names: new Intl.ListFormat(i18n.intlLocale, { type: 'conjunction' }).format(pick.held)
			})}
		</p>
	{/if}
</section>
