<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import FormError from '#lib/components/ui/FormError.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import LightboxFrame from '#lib/components/ui/LightboxFrame.svelte';
	import { mediaUrl, thumbnailUrl } from '#lib/media/urls.js';
	import { tick } from 'svelte';
	import PrivateMark from '#lib/components/ui/PrivateMark.svelte';
	import RemoveButton from '#lib/components/ui/RemoveButton.svelte';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import { dayLabel } from '#lib/dates/labels.js';
	import { agesLabel } from '#lib/gifts/labels.js';
	import type { GiftState } from '#lib/gifts/gifts.js';
	import { contactSectionPath } from '#lib/people/sections.js';
	import { whenChip } from '#lib/when/labels.js';
	import type { When } from '#lib/when/when.js';
	import { useGiftCurrency } from '#lib/gifts/currency.svelte.js';
	import { cardDay, withoutName } from '#lib/gifts/stock.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import type { StockFormItem } from './stock-command.js';

	// One stock item (docs/dev/02 §2.25.17): what it is, how many are still free, where it waits, and whom its pieces went to.
	interface Props {
		item: StockFormItem & {
			free: number;
			usedUp: boolean;
			pieces: readonly {
				giftId: string;
				contactId: string;
				contactName: string;
				avatarPhotoId: string | null;
				state: GiftState;
				when: When | null;
				givenOn: string | null;
			}[];
		};
		viewerId: string;
		error: string | null;
		onEdit: () => void;
		onAssign: () => void;
		/** *Who could this suit?*; null without an assistant. */
		onSuggest?: (() => void) | null;
		/** Whether Stella can be reached, which a suggestion needs. */
		online?: boolean;
	}
	let {
		item,
		viewerId,
		error,
		onEdit,
		onAssign,
		onSuggest = null,
		online = true
	}: Props = $props();

	const i18n = useI18n();
	const t = i18n.t;
	const currency = useGiftCurrency();

	let enlarged = $state(false);
	let thumbnail = $state<HTMLButtonElement>();
	const pictureAlt = $derived(t('gifts.stock.picture.alt', { title: item.title }));
	const shrink = () => {
		enlarged = false;
		void tick().then(() => thumbnail?.focus());
	};

	const ages = $derived(agesLabel(i18n, item));
	const shop = $derived(item.boughtAt ? t('gifts.stock.boughtAt', { shop: item.boughtAt }) : null);
	// A purchase day and its shop read as one phrase; the capture day stands apart from the shop.
	const days = $derived.by(() => {
		const { kind, day } = cardDay(item);
		const label = { day: dayLabel(i18n, day) };
		if (kind === 'added')
			return [shop, t('gifts.stock.addedOn', label)].filter((part) => part !== null);
		return [[t('gifts.stock.boughtOn', label), shop].filter((part) => part !== null).join(' ')];
	});
</script>

<article
	class={[
		'flex min-w-0 flex-col gap-2 rounded-app bg-card p-4 shadow-card',
		item.usedUp && 'opacity-70'
	]}
	data-testid="stock-item"
>
	<div class="flex items-start gap-3">
		{#if item.photoId}
			<button
				bind:this={thumbnail}
				type="button"
				class="size-14 shrink-0 cursor-pointer rounded-control bg-bg"
				onclick={() => (enlarged = true)}
				data-testid="stock-item-picture"
			>
				<img
					src={thumbnailUrl(item.photoId)}
					alt={pictureAlt}
					class="size-14 rounded-control object-cover"
				/>
			</button>
		{:else}
			<span
				class="grid size-14 shrink-0 place-items-center rounded-control bg-bg text-fg-subtle"
				aria-hidden="true"
			>
				<Icon name="stored" size={22} />
			</span>
		{/if}
		<div class="min-w-0 flex-1">
			<h2 class="font-semibold break-words text-fg" data-testid="stock-item-title">
				{item.title}
				{#if item.createdBy === viewerId && item.visibility === 'private'}
					<PrivateMark class="ml-1 align-middle text-xs font-normal" />
				{/if}
				{#if withoutName(item)}
					<span
						class="ml-1 inline-block rounded-full bg-warning-soft px-2 py-0.5 align-middle text-[0.8125rem] font-normal whitespace-nowrap"
						data-testid="stock-item-unnamed"
					>
						{t('gifts.stock.name.missing')}
					</span>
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
				{#each days as part (part)}<span data-testid="stock-item-day">{part}</span>{/each}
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
	{#if item.pieces.length > 0}
		<ul
			class="flex flex-col gap-1.5"
			aria-label={t('gifts.stock.pieces')}
			data-testid="stock-pieces"
		>
			{#each item.pieces as piece (piece.giftId)}
				<li class="flex min-w-0 items-center gap-2 text-sm" data-testid="stock-piece">
					<Avatar
						id={piece.contactId}
						name={piece.contactName}
						avatarPhotoId={piece.avatarPhotoId}
						size={22}
					/>
					<a
						href={contactSectionPath(piece.contactId, 'gifts')}
						class="min-w-0 flex-1 truncate text-fg hover:underline"
					>
						{piece.contactName}
					</a>
					<span class="shrink-0 text-xs text-fg-subtle">
						{piece.givenOn
							? t('gifts.stock.piece.given', { day: dayLabel(i18n, piece.givenOn) })
							: piece.when
								? whenChip(i18n, piece.when)
								: t('gifts.ready')}
					</span>
				</li>
			{/each}
		</ul>
	{/if}
	<FormError message={error} variant="inline" />
	<!-- In a narrow card the question takes a row of its own, whatever its words, so losing the connection moves nothing. -->
	<div class="@container">
		<div class="flex flex-wrap items-center justify-end gap-1">
			{#if item.free > 0}
				<Button
					variant="primary"
					size="sm"
					type="button"
					icon="gift"
					class={onSuggest ? 'mr-auto @sm:mr-0' : 'mr-auto'}
					onclick={onAssign}
					data-testid="stock-item-assign"
				>
					{t('gifts.stock.assign.open')}
				</Button>
				{#if onSuggest}
					<div class="order-last w-full @sm:order-none @sm:mr-auto @sm:w-auto">
						<Button
							variant="ghost"
							size="sm"
							type="button"
							icon="sparkle"
							disabled={!online}
							onclick={onSuggest}
							data-testid="stock-item-suggest"
						>
							{online ? t('gifts.stock.suggest.open') : t('assistant.needsConnection')}
						</Button>
					</div>
				{/if}
			{/if}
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
	</div>
	{#if enlarged && item.photoId}
		<LightboxFrame label={pictureAlt} onclose={shrink} testid="stock-picture-lightbox">
			<div class="flex justify-end">
				<Button
					variant="ghost"
					size="sm"
					type="button"
					icon="remove"
					label={t('common.close')}
					onclick={shrink}
				/>
			</div>
			<img
				src={mediaUrl(item.photoId)}
				alt={pictureAlt}
				class="mx-auto size-80 max-h-[70vh] max-w-full rounded-control object-contain"
			/>
		</LightboxFrame>
	{/if}
</article>
