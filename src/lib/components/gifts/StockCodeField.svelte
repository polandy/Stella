<script lang="ts">
	import { INPUT } from '#lib/components/ui/inputs.js';
	import type { CodeAnswer, CodeStrip } from '#lib/gifts/code-form.js';
	import { readProductCode } from '#lib/gifts/product-code.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';

	// The stock form's code field and the line under it (docs/dev/02 §2.25.17).
	interface Props {
		value: string;
		/** `edit` on an existing item, whose code is never looked up. */
		strip: CodeStrip | 'edit';
		answer: CodeAnswer | null;
		oninput: (value: string) => void;
		/** The field itself, for whoever puts the cursor into it. */
		input?: HTMLInputElement | undefined;
	}
	let { value, strip, answer, oninput, input = $bindable() }: Props = $props();

	const t = useTranslate();
	const uid = $props.id();

	const line = $derived.by(() => {
		switch (strip) {
			case 'bad': {
				const reading = readProductCode(value);
				return !reading.ok && reading.reason === 'shape'
					? t('errors.stock.badCodeShape')
					: t('errors.stock.badCode');
			}
			case 'found': {
				if (answer?.status !== 'found') return '';
				const source = t(`gifts.stock.code.source.${answer.source}`);
				const found = t('gifts.stock.code.found', { source });
				return answer.description === null
					? found
					: `${found} · ${t('gifts.stock.code.withDescription')}`;
			}
			case 'inStock':
				return answer?.status === 'inStock' ? t('gifts.stock.code.inStock', answer.item) : '';
			default:
				return t(`gifts.stock.code.${strip}`);
		}
	});
	const tone = $derived(
		strip === 'bad'
			? 'bg-danger-soft text-fg'
			: strip === 'found' || strip === 'inStock'
				? 'bg-bg-sunken text-fg'
				: strip === 'later' || strip === 'byHand'
					? 'bg-warning-soft text-fg'
					: 'text-fg-muted'
	);
</script>

<div>
	<label
		for="{uid}-code"
		class="mb-1.5 block text-xs font-semibold tracking-wide text-fg-subtle uppercase"
	>
		{t('gifts.stock.code.label')}
	</label>
	<input
		bind:this={input}
		id="{uid}-code"
		name="ean"
		inputmode="numeric"
		class={['block w-full', INPUT, strip === 'bad' && 'border-danger']}
		autocomplete="off"
		{value}
		aria-invalid={strip === 'bad'}
		aria-describedby="{uid}-strip"
		oninput={(event) => oninput(event.currentTarget.value)}
		data-testid="stock-code"
	/>
	<!-- 52 px in every state: the form must not jump as the answer arrives. -->
	<div
		id="{uid}-strip"
		class={['mt-1.5 flex h-13 items-center overflow-hidden rounded-control px-2.5', tone]}
		aria-live="polite"
		data-testid="stock-code-line"
	>
		<p class="text-xs leading-4">{line}</p>
	</div>
</div>
