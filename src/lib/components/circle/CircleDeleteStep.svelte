<script lang="ts">
	import { onMount } from 'svelte';
	import { enhance } from '#lib/forms/enhance.js';
	import Button from '#lib/components/ui/Button.svelte';
	import { circleDeletionSentences, type CircleDeletionCounts } from '#lib/circles/deletion.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { reveal } from '#lib/motion/motion.svelte.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import type { SubmitFunction } from '$app/forms';

	// Inline delete confirm (docs/dev/02 §2.4.2), counts asked only once open; the cursor starts on *Keep it* so a second Enter never deletes; no Undo: the reader lands on the circles list with a *deleted* toast.
	interface Props {
		circle: { id: string; name: string };
		/** Closes the step unchanged. */
		onclose: () => void;
	}

	let { circle, onclose }: Props = $props();

	const i18n = useI18n();
	const t = i18n.t;
	const removals = useRemovals();

	// `null` while counting; `'unknown'` when unreadable, and the deletion still works without numbers.
	let counts = $state<CircleDeletionCounts | 'unknown' | null>(null);
	let box = $state<HTMLFormElement>();

	onMount(() => {
		box?.querySelector<HTMLElement>('[data-keep]')?.focus();
		const abort = new AbortController();
		fetch(`/circles/${circle.id}/deletion`, { signal: abort.signal })
			.then(async (response) => {
				counts = response.ok ? ((await response.json()) as CircleDeletionCounts) : 'unknown';
			})
			.catch(() => {
				if (!abort.signal.aborted) counts = 'unknown';
			});
		return () => abort.abort();
	});

	const sentences = $derived(
		counts === null
			? [t('circles.delete.counting')]
			: counts === 'unknown'
				? [t('circles.delete.unknown', { name: circle.name })]
				: circleDeletionSentences(i18n, counts)
	);

	// The toast is said before the page leaves, from the layout that outlives it.
	const announce: SubmitFunction =
		() =>
		async ({ result, update }) => {
			if (result.type === 'redirect')
				removals.notify(t('circles.delete.done', { name: circle.name }));
			await update();
		};

	function onKeydown(event: KeyboardEvent) {
		if (event.key !== 'Escape' || event.defaultPrevented) return;
		event.preventDefault();
		onclose();
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<form
	bind:this={box}
	transition:reveal
	method="POST"
	action="?/deleteCircle"
	use:enhance={announce}
	onkeydown={onKeydown}
	aria-label={t('circles.delete.label', { name: circle.name })}
	class="flex flex-col gap-2 rounded-app bg-bg-sunken p-3"
	data-testid="circle-delete"
>
	<div aria-live="polite" class="flex flex-col gap-1">
		{#each sentences as sentence (sentence)}
			<p class="text-sm text-fg">{sentence}</p>
		{/each}
	</div>
	<div class="flex flex-wrap gap-2">
		<Button variant="danger" size="sm">{t('circles.delete.submit', { name: circle.name })}</Button>
		<Button variant="ghost" size="sm" type="button" data-keep onclick={onclose}>
			{t('circles.delete.keep')}
		</Button>
	</div>
</form>
