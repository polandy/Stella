<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import { INPUT } from '#lib/components/ui/inputs.js';
	import { STOCK_DESCRIPTION_MAX } from '#lib/gifts/stock.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';

	// What the article is, in the stock form (docs/dev/02 §2.25.17).
	let { value = $bindable('') }: { value?: string } = $props();

	const t = useI18n().t;
	const uid = $props.id();
</script>

<div>
	<label
		for="{uid}-description"
		class="mb-1.5 block text-xs font-semibold tracking-wide text-fg-subtle uppercase"
	>
		{t('gifts.stock.form.description')}
	</label>
	<!-- Fixed heights: the form must not move when a text arrives or goes. -->
	<textarea
		id="{uid}-description"
		name="description"
		class="{INPUT} block h-[101px] w-full resize-none"
		maxlength={STOCK_DESCRIPTION_MAX}
		placeholder={t('gifts.stock.form.descriptionPlaceholder')}
		bind:value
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
			disabled={value === ''}
			onclick={() => (value = '')}
			data-testid="stock-description-empty"
		>
			{t('gifts.stock.form.descriptionEmpty')}
		</Button>
	</div>
</div>
