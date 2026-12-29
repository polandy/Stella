<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import { INPUT } from '#lib/components/ui/inputs.js';
	import { uniformLine, uniformRow, UNIFORM_IDLE } from '#lib/gifts/uniform-form.js';
	import { UniformRewrite } from '#lib/gifts/uniform.svelte.js';
	import { descriptionButton, type DescriptionState } from '#lib/gifts/code-form.js';
	import { STOCK_DESCRIPTION_MAX } from '#lib/gifts/stock.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { onDestroy, onMount } from 'svelte';
	import { deserialize } from '$app/forms';
	import { page } from '$app/state';
	import StockUniformRow from './StockUniformRow.svelte';

	// What the article is, in the stock form (docs/dev/02 §2.25.17).
	interface Props {
		field: DescriptionState;
		/** One more of a stored item writes no description. */
		disabled: boolean;
	}
	let { field = $bindable(), disabled }: Props = $props();

	const t = useI18n().t;
	/** Where *Use our form* sends the text, from the stock page's load; null without an assistant. */
	const assistantHost = $derived<string | null>(page.data.assistantHost ?? null);
	const value = $derived(disabled ? '' : field.text);
	const button = $derived(disabled ? 'none' : descriptionButton(field));
	// Lives as long as the open form does, so closing it gives a running call up.
	const uniform = new UniformRewrite(
		{
			read: () => field.text,
			write: (text) => {
				if (text !== field.text) write(text);
			}
		},
		deserialize
	);
	onMount(() => uniform.watch());
	onDestroy(() => uniform.reset());
	// The field of a box already in stock is closed, so nothing may be rewritten into it.
	$effect(() => {
		if (disabled) uniform.cancel();
	});
	const rewrite = $derived(
		uniformRow(disabled ? UNIFORM_IDLE : uniform.state, {
			text: field.text,
			online: uniform.online,
			locked: disabled
		})
	);

	const line = $derived(uniformLine(rewrite.note, assistantHost));

	function markOf(): string | null {
		if (disabled) return null;
		if (rewrite.fromAssistant) return t('gifts.stock.uniform.fromAssistant');
		if (field.suggestion === null) return null;
		if (field.text === field.suggestion) return t('gifts.stock.code.fromLookup');
		return field.text.trim() === '' ? t('gifts.stock.code.emptied') : null;
	}
	const mark = $derived(markOf());
	const write = (text: string) => (field = { ...field, text });

	const uid = $props.id();
</script>

<svelte:window ononline={() => uniform.watch()} onoffline={() => uniform.watch()} />

<div>
	<div class="mb-1.5 flex items-baseline justify-between gap-2 text-xs">
		<label for="{uid}-description" class="font-semibold tracking-wide text-fg-subtle uppercase">
			{t('gifts.stock.form.description')}
		</label>
		<span class="truncate text-fg-subtle" data-testid="stock-description-mark">{mark}</span>
	</div>
	<!-- Fixed heights: the form must not move when a text arrives or goes. -->
	<textarea
		id="{uid}-description"
		name="description"
		class="{INPUT} block h-[101px] w-full resize-none disabled:opacity-60"
		maxlength={STOCK_DESCRIPTION_MAX}
		placeholder={t('gifts.stock.form.descriptionPlaceholder')}
		{value}
		{disabled}
		oninput={(event) => write(event.currentTarget.value)}
		data-testid="stock-description"></textarea>
	<div class="flex h-12 items-center gap-2">
		<span
			class="min-w-0 flex-1 truncate text-xs text-fg-subtle"
			data-testid="stock-description-hint"
		>
			{value === ''
				? t('gifts.stock.form.descriptionHint')
				: t('gifts.stock.form.descriptionCount', {
						n: value.length,
						max: STOCK_DESCRIPTION_MAX
					})}
		</span>
		<Button
			variant="secondary"
			size="sm"
			type="button"
			class="w-[10.5rem] shrink-0"
			disabled={button === 'none'}
			onclick={() => write(button === 'restore' ? (field.suggestion ?? '') : '')}
			data-testid="stock-description-empty"
		>
			{button === 'restore'
				? t('gifts.stock.code.useSuggestion')
				: t('gifts.stock.form.descriptionEmpty')}
		</Button>
	</div>
	{#if line}
		<StockUniformRow
			row={rewrite}
			{line}
			onstart={() => uniform.start()}
			oncancel={() => uniform.cancel()}
			onback={() => uniform.back()}
		/>
	{/if}
</div>
