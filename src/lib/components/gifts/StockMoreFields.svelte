<script lang="ts">
	import DateField from '#lib/components/ui/DateField.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import { INPUT } from '#lib/components/ui/inputs.js';
	import { useGiftCurrency } from '#lib/gifts/currency.svelte.js';
	import { STOCK_MAX_AGE } from '#lib/gifts/stock.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import type { StockFormItem } from './stock-command.js';

	// What the stock form keeps folded under *More* (docs/dev/02 §2.25.17).
	interface Props {
		item: StockFormItem | null;
		today: string;
		open: boolean;
	}
	let { item, today, open = $bindable() }: Props = $props();

	const t = useTranslate();
	const currency = useGiftCurrency();
	const LABEL = 'mb-1.5 block text-xs font-semibold tracking-wide text-fg-subtle uppercase';
</script>

<button
	type="button"
	class="inline-flex items-center gap-1 self-start text-xs font-semibold tracking-wide text-fg-subtle uppercase hover:text-fg"
	aria-expanded={open}
	onclick={() => (open = !open)}
	data-testid="stock-more"
>
	<Icon name={open ? 'collapse' : 'expand'} size={12} />{t('gifts.stock.form.more.open')}
</button>
<!-- Folded, not dropped: what the fold holds is posted either way. -->
<div class={['flex flex-col gap-4', !open && 'hidden']}>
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
