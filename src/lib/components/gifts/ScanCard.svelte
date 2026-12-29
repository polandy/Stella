<script lang="ts">
	import { issueCommandOrNull } from '#lib/commands/issue.svelte.js';
	import Button from '#lib/components/ui/Button.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import { INPUT } from '#lib/components/ui/inputs.js';
	import Spinner from '#lib/components/ui/Spinner.svelte';
	import { enhance } from '#lib/forms/enhance.js';
	import { shownPicture } from '#lib/gifts/code-form.js';
	import { CodeLookup } from '#lib/gifts/code-lookup.svelte.js';
	import { CARD_LOOKUP_MS, cardFields, cardKind, cardSaveLabel } from '#lib/gifts/scan-series.js';
	import { StockPicture } from '#lib/gifts/stock-picture.svelte.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import { thumbnailUrl } from '#lib/media/urls.js';
	import { keepable } from '#lib/pwa/keepable.js';
	import { onDestroy, onMount, untrack } from 'svelte';
	import type { SubmitFunction } from '$app/forms';
	import { stockAddCommand } from './stock-command.js';
	import StockCountField from './StockCountField.svelte';

	// The card of one code while scanning several in a row (docs/dev/02 §2.25.17): 252 px in every state, the button at its foot.
	interface Props {
		code: string;
		places: readonly string[];
		place: string | null;
		before: (code: string) => Promise<void>;
		/** The add is held on the device (true), or Stella refused it (false). */
		onheld: (held: boolean) => void;
		/** The add was taken or kept, under `title`. */
		ondone: (title: string) => void;
		onrefused: (reason: string) => void;
	}
	let { code, places, place = $bindable(), before, onheld, ondone, onrefused }: Props = $props();

	const t = useTranslate();
	const picture = new StockPicture();
	const lookup = new CodeLookup(
		untrack(() => before),
		(answer) => picture.answer(answer),
		{ delayMs: 0, timeoutMs: CARD_LOOKUP_MS }
	);
	onMount(() => {
		lookup.reset(code, false);
		lookup.ask();
	});
	onDestroy(() => lookup.stop());

	let count = $state(1);
	let name = $state('');
	let sending = $state(false);

	const answer = $derived(lookup.answer);
	const kind = $derived(cardKind(lookup));
	const fields = $derived(cardFields({ code, answer, name, count, place }));
	const shown = $derived(shownPicture(picture.slot));

	function refuse(reason: string) {
		sending = false;
		onheld(false);
		onrefused(reason);
	}

	const keep = keepable(
		{
			toCommand: (data, id) => issueCommandOrNull(stockAddCommand(data, id)),
			about: (data) => String(data.get('title')),
			errorKey: 'stockAddError',
			photos: async () => {
				await before(code);
				return picture.kept();
			},
			onQueued: () => onheld(true),
			onRefused: refuse,
			onApplied: (_result, command) => done(command),
			onKept: (command) => done(command)
		},
		// Fields that are no command go to the action, which says why.
		() =>
			async ({ result }) => {
				if (result.type === 'failure') refuse(String(result.data?.stockAddError));
				else refuse(t('errors.stock.couldNotSave'));
			}
	);
	function done(command: Parameters<Parameters<typeof keepable>[0]['onKept']>[0]) {
		if (command.type === 'stock.add') ondone(command.payload.title);
	}

	const save: SubmitFunction = (input) => {
		if (sending || kind === 'looking') return input.cancel();
		sending = true;
		for (const [key, value] of Object.entries(fields)) input.formData.set(key, value);
		return keep(input);
	};

	const SLOT = 'grid size-14 shrink-0 place-items-center rounded-control';
	const EMPTY = `${SLOT} border border-dashed border-border bg-bg text-fg-subtle`;
	const CHIP =
		'shrink-0 rounded-full border border-border bg-bg px-3 py-1 text-[0.8125rem] whitespace-nowrap text-fg-muted aria-pressed:border-primary aria-pressed:bg-primary-soft aria-pressed:font-medium aria-pressed:text-primary pointer-coarse:py-2';
</script>

{#snippet box()}
	<span class={EMPTY} aria-hidden="true"><Icon name="stored" size={22} /></span>
{/snippet}

{#snippet chips()}
	<div class="flex min-w-0 gap-1.5 overflow-x-auto p-0.5" data-testid="scan-places">
		{#each places as offer (offer)}
			<button
				type="button"
				class={CHIP}
				aria-pressed={place === offer}
				onclick={() => (place = place === offer ? null : offer)}
			>
				{offer}
			</button>
		{/each}
	</div>
{/snippet}

<form method="POST" action="?/addStock" use:enhance={save} class="contents" novalidate>
	<div class="flex min-h-14 items-center gap-3" data-testid="scan-card" data-kind={kind}>
		{#if answer?.status === 'inStock' && answer.item.photoId}
			<img
				src={thumbnailUrl(answer.item.photoId)}
				alt=""
				class="size-14 shrink-0 rounded-control object-cover"
			/>
		{:else if shown === 'suggestion'}
			<button
				type="button"
				class="relative size-14 shrink-0 cursor-pointer rounded-control"
				aria-label={t('gifts.stock.code.dropPicture')}
				onclick={() => picture.tap()}
				data-testid="scan-picture-remove"
			>
				<img src={picture.slot.suggestion} alt="" class="size-14 rounded-control object-cover" />
				<span
					class="absolute top-0.5 right-0.5 grid size-5 place-items-center rounded-full bg-card text-fg shadow-card"
				>
					<Icon name="remove" size={12} />
				</span>
			</button>
		{:else if picture.slot.dropped}
			<button
				type="button"
				class="{EMPTY} cursor-pointer"
				aria-label={t('gifts.stock.code.useSuggestion')}
				onclick={() => picture.tap()}
				data-testid="scan-picture-restore"
			>
				<Icon name="restore" size={20} />
			</button>
		{:else}
			{@render box()}
		{/if}
		<div class="min-w-0 flex-1">
			{#if answer?.status === 'found'}
				<p class="truncate font-semibold">{answer.title}</p>
				<p class="truncate text-sm text-fg-muted">
					{code} · {t(`gifts.stock.code.source.${answer.source}`)}
				</p>
				{#if answer.description}
					<p class="truncate text-xs leading-[1.125rem] text-fg-muted">
						{answer.description.split('\n')[0]}
					</p>
				{/if}
			{:else if answer?.status === 'inStock'}
				<p class="truncate font-semibold">{answer.item.title}</p>
				<p class="truncate text-sm text-fg-muted">{t('gifts.stock.scan.has', answer.item)}</p>
			{:else if kind === 'looking'}
				<p class="flex items-center gap-2 font-semibold">
					<Spinner />{t('gifts.stock.code.looking')}
				</p>
				<p class="truncate text-sm text-fg-muted">{code}</p>
			{:else if kind === 'later'}
				<p class="font-semibold">
					{code}
					<span class="text-sm font-normal text-fg-muted">· {t('gifts.stock.scan.nameLater')}</span>
				</p>
			{:else}
				<p class="text-sm text-fg-muted">
					{code} · {kind === 'byHand'
						? t('gifts.stock.code.byHand')
						: t('gifts.stock.scan.unknown')}
				</p>
			{/if}
		</div>
	</div>

	{#if kind === 'found'}
		<div><StockCountField bind:count bare /></div>
		{@render chips()}
	{:else if kind === 'inStock' && answer?.status === 'inStock'}
		<div class="flex items-center gap-3">
			<StockCountField bind:count bare />
			<span class="text-sm">
				{t('gifts.stock.scan.makes', { count: answer.item.count + (Number(count) || 0) })}
			</span>
		</div>
	{:else}
		{#if kind === 'unknown' || kind === 'byHand'}
			<input
				class="{INPUT} w-full"
				bind:value={name}
				placeholder={t('gifts.stock.scan.name')}
				aria-label={t('gifts.stock.scan.name')}
				autocomplete="off"
				data-testid="scan-name"
			/>
		{:else if kind === 'later'}
			<p class="rounded-control bg-warning-soft px-2.5 py-1.5 text-xs leading-4">
				{t('gifts.stock.scan.offline')}
			</p>
		{/if}
		<div class="flex items-center gap-2">
			<StockCountField bind:count bare />
			{@render chips()}
		</div>
	{/if}

	<Button
		variant="primary"
		type="submit"
		class="mt-auto w-full shrink-0"
		disabled={kind === 'looking' || sending || picture.busy}
		data-testid="scan-save"
	>
		{t(cardSaveLabel(kind))}
	</Button>
</form>
