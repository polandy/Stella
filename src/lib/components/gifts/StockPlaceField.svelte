<script lang="ts">
	import { INPUT } from '#lib/components/ui/inputs.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';

	// *Where is it kept?* of the stock form (docs/dev/02 §2.25.17).
	let { offered, place = $bindable() }: { offered: readonly string[]; place: string | null } =
		$props();

	const t = useTranslate();
	let elsewhere = $state(false);

	const LABEL = 'mb-1.5 block text-xs font-semibold tracking-wide text-fg-subtle uppercase';
	const CHIP =
		'rounded-full border border-border bg-bg px-3 py-1 text-[0.8125rem] text-fg-muted aria-pressed:border-primary aria-pressed:bg-primary-soft aria-pressed:font-medium aria-pressed:text-primary';
</script>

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
