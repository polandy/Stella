<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import FormError from '#lib/components/ui/FormError.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import PrivateMark from '#lib/components/ui/PrivateMark.svelte';
	import RemoveButton from '#lib/components/ui/RemoveButton.svelte';
	import { dayLabel } from '#lib/dates/labels.js';
	import { useGiftCurrency } from '#lib/gifts/currency.svelte.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import type { StockFormItem } from './stock-command.js';

	// One stock item (docs/dev/02 §2.25.17): what it is, how many are still free, where it waits.
	interface Props {
		item: StockFormItem & { free: number; usedUp: boolean };
		viewerId: string;
		error: string | null;
		onEdit: () => void;
	}
	let { item, viewerId, error, onEdit }: Props = $props();

	const i18n = useI18n();
	const t = i18n.t;
	const currency = useGiftCurrency();

	const ages = $derived(
		item.ageFrom !== null && item.ageTo !== null
			? t('gifts.stock.ageRange', { from: item.ageFrom, to: item.ageTo })
			: item.ageFrom !== null
				? t('gifts.stock.ageFrom', { from: item.ageFrom })
				: item.ageTo !== null
					? t('gifts.stock.ageTo', { to: item.ageTo })
					: null
	);
	const bought = $derived(
		[
			item.boughtOn ? t('gifts.stock.boughtOn', { day: dayLabel(i18n, item.boughtOn) }) : null,
			item.boughtAt ? t('gifts.stock.boughtAt', { shop: item.boughtAt }) : null
		]
			.filter((part) => part !== null)
			.join(' ')
	);
</script>

<article
	class={[
		'flex min-w-0 flex-col gap-2 rounded-app bg-card p-4 shadow-card',
		item.usedUp && 'opacity-70'
	]}
	data-testid="stock-item"
>
	<div class="flex items-start gap-3">
		<span
			class="grid size-12 shrink-0 place-items-center rounded-control bg-bg text-fg-subtle"
			aria-hidden="true"
		>
			<Icon name="stored" size={22} />
		</span>
		<div class="min-w-0 flex-1">
			<h2 class="font-semibold break-words text-fg" data-testid="stock-item-title">
				{item.title}
				{#if item.createdBy === viewerId && item.visibility === 'private'}
					<PrivateMark class="ml-1 align-middle text-xs font-normal" />
				{/if}
			</h2>
			<p class="mt-1 flex flex-wrap items-center gap-1.5 text-[0.8125rem]">
				<span
					class={[
						'rounded-full px-2 py-0.5',
						item.free > 0
							? 'bg-success-soft font-semibold text-success-text'
							: 'bg-bg-sunken text-fg-muted'
					]}
					data-testid="stock-item-free"
				>
					{t('gifts.stock.free', { count: item.free })}
				</span>
				<span class="text-fg-subtle" data-testid="stock-item-count">
					{t('gifts.stock.bought', { count: item.count })}
				</span>
			</p>
			<p class="mt-1.5 flex flex-wrap gap-x-2.5 gap-y-1 text-[0.8125rem] text-fg-subtle">
				{#if item.storedAt}
					<span class="inline-flex items-center gap-1" data-testid="stock-item-place">
						<Icon name="stored" size={13} />{item.storedAt}
					</span>
				{/if}
				{#if ages}<span>{ages}</span>{/if}
				{#if item.value !== null}<span>{currency.label(item.value)}</span>{/if}
				{#if bought}<span>{bought}</span>{/if}
			</p>
			{#if item.note}<p class="mt-1.5 text-sm break-words text-fg-muted">{item.note}</p>{/if}
			{#if item.url}
				<a
					href={item.url}
					class="mt-1 block truncate text-sm text-link hover:underline"
					target="_blank"
					rel="noopener noreferrer"
				>
					{item.url}
				</a>
			{/if}
		</div>
	</div>
	<FormError message={error} variant="inline" />
	<div class="flex items-center justify-end gap-1">
		<Button
			variant="ghost"
			size="sm"
			type="button"
			icon="rename"
			label={t('gifts.stock.form.edit', { title: item.title })}
			onclick={onEdit}
			data-testid="stock-item-edit"
		/>
		<RemoveButton
			kind="stock"
			id={item.id}
			action="?/removeStock"
			fields={{ stockItemId: item.id }}
			label={t('gifts.stock.remove', { title: item.title })}
			removed={t('gifts.stock.removed')}
		/>
	</div>
</article>
