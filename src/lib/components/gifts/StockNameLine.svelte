<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import { enhance } from '#lib/forms/enhance.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import type { SubmitFunction } from '$app/forms';

	// The items saved by their code alone, counted above the stock, and *Look up names* for them (docs/dev/02 §2.25.17).
	let { count, canLookUp }: { count: number; canLookUp: boolean } = $props();

	const t = useI18n().t;
	const removals = useRemovals();
	let asking = $state(false);

	const lookUp: SubmitFunction = () => {
		asking = true;
		return async ({ result, update }) => {
			// Out of reach: the list stays on screen instead of giving way to an error page.
			if (result.type === 'error') {
				asking = false;
				removals.notify(t('errors.stock.couldNotSave'));
				return;
			}
			await update();
			asking = false;
			if (result.type !== 'success') return;
			const { named, left } = result.data?.nameStock as { named: number; left: number }; // cast: the shape `?/nameStock` returns
			removals.notify(
				left === 0 ? t('gifts.stock.name.all') : t('gifts.stock.name.answer', { named, left })
			);
		};
	};
</script>

<!-- Stays mounted at none: the answer of the last press is said from here. -->
{#if count > 0}
	<div class="rounded-app bg-warning-soft p-4" data-testid="stock-unnamed">
		<p class="font-semibold text-fg">{t('gifts.stock.name.count', { count })}</p>
		<p class="text-sm text-fg-muted">{t('gifts.stock.name.why')}</p>
		{#if canLookUp}
			<form method="POST" action="?/nameStock" use:enhance={lookUp} class="mt-2">
				<Button size="sm" type="submit" disabled={asking}>{t('gifts.stock.name.lookUp')}</Button>
			</form>
		{/if}
	</div>
{/if}
