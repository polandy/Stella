<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import { INPUT } from '#lib/components/ui/inputs.js';
	import { STOCK_MAX_COUNT } from '#lib/gifts/stock.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';

	// *How many?* of the stock form and the scan card (docs/dev/02 §2.25.17).
	let { count = $bindable(), bare = false }: { count: number; bare?: boolean } = $props();

	const t = useTranslate();
	const uid = $props.id();
	const step = (by: number) =>
		(count = Math.min(STOCK_MAX_COUNT, Math.max(1, (Number(count) || 0) + by)));
</script>

<div>
	<label
		for="{uid}-count"
		class={bare
			? 'sr-only'
			: 'mb-1.5 block text-xs font-semibold tracking-wide text-fg-subtle uppercase'}
	>
		{t('gifts.stock.form.count')}
	</label>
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
