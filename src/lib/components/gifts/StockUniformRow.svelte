<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import Spinner from '#lib/components/ui/Spinner.svelte';
	import type { UniformLine, UniformRow } from '#lib/gifts/uniform-form.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';

	// *Use our form* under the description (docs/dev/02 §2.28.17): the note and the one button.
	interface Props {
		row: UniformRow;
		line: UniformLine;
		onstart: () => void;
		oncancel: () => void;
		onback: () => void;
	}
	let { row, line, onstart, oncancel, onback }: Props = $props();

	const t = useI18n().t;
	const note = $derived(
		line.note === 'goesTo'
			? t('gifts.stock.uniform.goesTo', { host: line.host })
			: t(`gifts.stock.uniform.${line.note}`)
	);
	const failed = $derived(
		row.note === 'unusable' || row.note === 'unreachable' || row.note === 'slow'
	);
	/** *Cancel* carries no icon. */
	const icon = $derived(
		row.button === 'cancel'
			? {}
			: { icon: row.button === 'uniform' ? ('sparkle' as const) : ('restore' as const) }
	);
	const act = () =>
		row.button === 'cancel' ? oncancel() : row.button === 'original' ? onback() : onstart();
</script>

<!-- Fixed height and button width: no label and no answer moves the form. -->
<div class="flex h-12 items-center gap-2">
	<div
		class="flex min-w-0 flex-1 items-center gap-1.5 text-[0.8125rem] leading-[1.45] {row.note ===
			'done' || failed
			? 'text-fg'
			: 'text-fg-muted'}"
		role="status"
		data-testid="stock-uniform-note"
	>
		{#if row.note === 'working'}
			<Spinner />
		{:else if row.note === 'done'}
			<Icon name="done" class="text-success-text max-[379px]:hidden" />
		{:else if failed}
			<Icon name="offline" class="text-danger max-[379px]:hidden" />
		{/if}
		<span class="line-clamp-2 min-w-0 wrap-anywhere">{note}</span>
	</div>
	<Button
		variant="secondary"
		size="sm"
		type="button"
		class="w-[10.5rem] shrink-0"
		{...icon}
		disabled={row.disabled}
		onclick={act}
		data-testid="stock-uniform"
	>
		{t(`gifts.stock.uniform.${row.button === 'uniform' ? 'use' : row.button}`)}
	</Button>
</div>
