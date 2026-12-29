<script lang="ts">
	import { issueCommandOrNull } from '#lib/commands/issue.svelte.js';
	import Button from '#lib/components/ui/Button.svelte';
	import DateField from '#lib/components/ui/DateField.svelte';
	import FormError from '#lib/components/ui/FormError.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import { INPUT } from '#lib/components/ui/inputs.js';
	import { syncModal } from '#lib/components/ui/modal.js';
	import { enhance } from '#lib/forms/enhance.js';
	import { useGiftCurrency } from '#lib/gifts/currency.svelte.js';
	import { dayLabel } from '#lib/dates/labels.js';
	import { STOCK_MAX_AGE, STOCK_MAX_COUNT } from '#lib/gifts/stock.js';
	import { StockPicture } from '#lib/gifts/stock-picture.svelte.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { keepable } from '#lib/pwa/keepable.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { savedEnhance } from '#lib/undo/saved.js';
	import StockDescriptionField from './StockDescriptionField.svelte';
	import StockPictureRow from './StockPictureRow.svelte';
	import type { SubmitFunction } from '$app/forms';
	import {
		parseStockAdded,
		stockAddCommand,
		stockAddedText,
		type StockFormItem
	} from './stock-command.js';

	// *Add to stock* and changing an item (docs/dev/02 §2.25.17): a bottom sheet on a phone, a dialog on a desktop; adding saves through the outbox.
	interface Props {
		open: boolean;
		/** The item being changed; null adds a new one. */
		item: StockFormItem | null;
		/** The stock as listed: an add that raised one of them names it. */
		stock: readonly StockFormItem[];
		/** Where stock and bought gifts already wait, offered as chips. */
		places: readonly string[];
		today: string;
		viewerId: string;
		error: string | null;
	}
	let { open = $bindable(), item, stock, places, today, viewerId, error }: Props = $props();

	const i18n = useI18n();
	const t = i18n.t;
	const removals = useRemovals();
	const currency = useGiftCurrency();
	const uid = $props.id();
	const titleId = `${uid}-stock-title`;
	let dialog = $state<HTMLDialogElement>();

	let count = $state(1);
	let place = $state<string | null>(null);
	let elsewhere = $state(false);
	let moreOpen = $state(false);
	let description = $state('');
	const picture = new StockPicture();

	/** Only the author decides who sees an item; a new one is the viewer's own. */
	const mayChooseVisibility = $derived(item === null || item.createdBy === viewerId);
	const offered = $derived(
		item?.storedAt && !places.includes(item.storedAt) ? [item.storedAt, ...places] : places
	);

	$effect(() => {
		syncModal(dialog, open, () => {
			count = item?.count ?? 1;
			place = item?.storedAt ?? null;
			elsewhere = false;
			description = item?.description ?? '';
			picture.reset(item?.photoId ?? null);
			moreOpen =
				item !== null &&
				[item.note, item.url, item.value, item.ageFrom, item.ageTo, item.boughtAt].some(
					(field) => field !== null
				);
		});
	});

	const close = () => (open = false);
	const step = (by: number) => (count = Math.min(STOCK_MAX_COUNT, Math.max(1, count + by)));
	const titleOf = (data: FormData) => String(data.get('title') ?? '').trim();

	// A new item saves through the outbox, kept when Stella cannot take it (docs/dev/02 §2.18).
	const keepAdd = $derived(
		keepable(
			{
				toCommand: (data, id) => issueCommandOrNull(stockAddCommand(data, id)),
				about: titleOf,
				errorKey: 'stockAddError',
				photos: async () => picture.kept,
				onApplied: (result, command) => {
					const typed = command.type === 'stock.add' ? command.payload.title : '';
					removals.notify(stockAddedText(t, parseStockAdded(result), typed, stock));
					close();
				},
				onKept: close
			},
			savedEnhance(removals, t('components.saved'), close)
		)
	);
	const saveEdit: SubmitFunction = (input) => {
		const follow = picture.followUp(item!.id, titleOf(input.formData));
		return savedEnhance(removals, t('components.saved'), () => {
			close();
			follow();
		})(input);
	};

	const LABEL = 'mb-1.5 block text-xs font-semibold tracking-wide text-fg-subtle uppercase';
	const CHIP =
		'rounded-full border border-border bg-bg px-3 py-1 text-[0.8125rem] text-fg-muted aria-pressed:border-primary aria-pressed:bg-primary-soft aria-pressed:font-medium aria-pressed:text-primary';
</script>

<dialog
	bind:this={dialog}
	aria-labelledby={titleId}
	onclose={close}
	onclick={(event) => event.target === event.currentTarget && dialog?.close()}
	class="mx-auto mt-auto mb-0 w-full max-w-lg rounded-t-app border border-border bg-card p-0 text-fg shadow-pop backdrop:bg-bg-sunken/70 backdrop:backdrop-blur-sm md:m-auto md:rounded-app"
	data-testid="stock-sheet"
>
	{#if open}
		<form
			method="POST"
			action={item ? '?/editStock' : '?/addStock'}
			use:enhance={item ? saveEdit : keepAdd}
			class="flex max-h-[88vh] flex-col"
		>
			{#if item}
				<input type="hidden" name="stockItemId" value={item.id} />
				<!-- No field shows this yet; without it a save would empty it. -->
				<input type="hidden" name="ean" value={item.ean ?? ''} />
			{/if}
			<header class="flex items-start gap-1 px-4 pt-4">
				<h2 id={titleId} class="min-w-0 flex-1 text-lg font-semibold break-words">
					{item ? t('gifts.stock.form.edit', { title: item.title }) : t('gifts.stock.add')}
				</h2>
				<Button
					variant="ghost"
					size="sm"
					type="button"
					icon="remove"
					label={t('common.close')}
					onclick={close}
				/>
			</header>

			<div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pt-2 pb-3">
				<FormError message={error} variant="inline" />

				<label class="flex flex-col">
					<span class={LABEL}>{t('gifts.form.what')}</span>
					<!-- svelte-ignore a11y_autofocus -- the sheet opened on the member's own tap, to name the present -->
					<input
						name="title"
						class={INPUT}
						required
						autofocus
						value={item?.title ?? ''}
						autocomplete="off"
						data-testid="stock-title"
					/>
				</label>

				<StockPictureRow {picture} />

				<div>
					<label for="{uid}-count" class={LABEL}>{t('gifts.stock.form.count')}</label>
					<div class="inline-flex items-center gap-1">
						<Button
							variant="secondary"
							size="sm"
							type="button"
							icon="subtract"
							label={t('gifts.stock.form.fewer')}
							disabled={count <= 1}
							onclick={() => step(-1)}
						/>
						<input
							id="{uid}-count"
							name="count"
							inputmode="numeric"
							class="{INPUT} w-16 text-center tabular-nums"
							bind:value={count}
							data-testid="stock-count"
						/>
						<Button
							variant="secondary"
							size="sm"
							type="button"
							icon="add"
							label={t('gifts.stock.form.more')}
							disabled={count >= STOCK_MAX_COUNT}
							onclick={() => step(1)}
						/>
					</div>
				</div>

				<fieldset>
					<legend class={LABEL}>{t('gifts.stock.form.where')}</legend>
					<div class="flex flex-wrap gap-1.5" data-testid="stock-places">
						{#each offered as offer (offer)}
							<button
								type="button"
								class={CHIP}
								aria-pressed={!elsewhere && place === offer}
								onclick={() => {
									elsewhere = false;
									place = place === offer ? null : offer;
								}}
							>
								{offer}
							</button>
						{/each}
						<button
							type="button"
							class={CHIP}
							aria-pressed={elsewhere}
							onclick={() => {
								elsewhere = !elsewhere;
								place = null;
							}}
							data-testid="stock-elsewhere"
						>
							{t('gifts.stock.form.elsewhere')}
						</button>
					</div>
					{#if elsewhere}
						<input
							name="storedAt"
							class="{INPUT} mt-2 w-full"
							aria-label={t('gifts.stock.form.where')}
							autocomplete="off"
							data-testid="stock-stored-at"
						/>
					{:else if place}
						<input type="hidden" name="storedAt" value={place} />
					{/if}
				</fieldset>
				<StockDescriptionField bind:value={description} />

				<button
					type="button"
					class="inline-flex items-center gap-1 self-start text-xs font-semibold tracking-wide text-fg-subtle uppercase hover:text-fg"
					aria-expanded={moreOpen}
					onclick={() => (moreOpen = !moreOpen)}
					data-testid="stock-more"
				>
					<Icon name={moreOpen ? 'collapse' : 'expand'} size={12} />{t(
						'gifts.stock.form.more.open'
					)}
				</button>
				<!-- Folded, not dropped: what the fold holds is posted either way. -->
				<div class={['flex flex-col gap-4', !moreOpen && 'hidden']}>
					<div class="flex flex-col gap-3">
						<div class="flex flex-col">
							<span class={LABEL}>{t('gifts.stock.form.boughtOn')}</span>
							<DateField
								name="boughtOn"
								value={item ? (item.boughtOn ?? '') : today}
								label={t('gifts.stock.form.boughtOn')}
								max={today}
							/>
						</div>
						<label class="flex flex-col">
							<span class={LABEL}>{t('gifts.stock.form.boughtAt')}</span>
							<input
								name="boughtAt"
								class={INPUT}
								placeholder={t('gifts.stock.form.boughtAtPlaceholder')}
								value={item?.boughtAt ?? ''}
							/>
						</label>
					</div>
					<label class="flex flex-col">
						<span class={LABEL}>
							{t('gifts.form.value')}{currency.currency ? ` (${currency.currency})` : ''}
						</span>
						<input
							name="value"
							inputmode="decimal"
							class="{INPUT} w-32"
							value={item?.value ?? ''}
							data-testid="stock-value"
						/>
						<span class="mt-1 text-xs text-fg-subtle">{t('gifts.stock.form.valueHint')}</span>
					</label>
					<fieldset>
						<legend class={LABEL}>{t('gifts.stock.ages')}</legend>
						<div class="flex items-center gap-2">
							<input
								name="ageFrom"
								inputmode="numeric"
								class="{INPUT} w-20"
								aria-label={t('gifts.stock.form.ageFrom')}
								placeholder={t('gifts.stock.form.ageFrom')}
								value={item?.ageFrom ?? ''}
								data-testid="stock-age-from"
							/>
							<span aria-hidden="true">–</span>
							<input
								name="ageTo"
								inputmode="numeric"
								class="{INPUT} w-20"
								aria-label={t('gifts.stock.form.ageTo')}
								placeholder={t('gifts.stock.form.ageTo')}
								value={item?.ageTo ?? ''}
								data-testid="stock-age-to"
							/>
							<span class="text-xs text-fg-subtle">1–{STOCK_MAX_AGE}</span>
						</div>
					</fieldset>
					<label class="flex flex-col">
						<span class={LABEL}>{t('gifts.form.note')}</span>
						<textarea name="note" rows="2" class={INPUT}>{item?.note ?? ''}</textarea>
					</label>
					<label class="flex flex-col">
						<span class={LABEL}>{t('gifts.form.link')}</span>
						<input name="url" type="url" class={INPUT} value={item?.url ?? ''} />
					</label>
				</div>
				{#if item}
					<p class="text-xs text-fg-subtle" data-testid="stock-added-on">
						{t('gifts.stock.form.addedOn', { day: dayLabel(i18n, item.addedOn) })}
					</p>
				{/if}
			</div>

			<footer class="flex flex-wrap items-center gap-2 border-t border-border-subtle px-4 py-3">
				{#if mayChooseVisibility}
					<label class="flex min-w-0 flex-1 items-center gap-2 text-sm text-fg-muted">
						<input
							type="checkbox"
							name="visibility"
							value="private"
							checked={item?.visibility === 'private'}
							data-testid="stock-private"
						/>
						{t('gifts.stock.form.private')}
					</label>
				{:else}
					<span class="min-w-0 flex-1 text-sm text-fg-muted">{t('gifts.stock.form.shared')}</span>
				{/if}
				<Button variant="primary" type="submit" disabled={picture.busy} data-testid="stock-save">
					{item ? t('common.save') : t('gifts.stock.form.save', { count })}
				</Button>
			</footer>
		</form>
	{/if}
</dialog>
