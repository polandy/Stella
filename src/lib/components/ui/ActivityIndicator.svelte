<script lang="ts">
	// "Still working" for the whole app (docs/dev/05 §5.7): fixed, so it takes no layout space; the region is always mounted, polite and without the `status` role, which the inline hint keeps.
	import { cubicOut } from 'svelte/easing';
	import { fade, fly } from 'svelte/transition';
	import { prefersReducedMotion } from 'svelte/motion';

	let { busy = false, label }: { busy?: boolean; label: string } = $props();

	/** Motion is the decoration here, so it is the first thing to go when it is not wanted. */
	const enterMs = $derived(prefersReducedMotion.current ? 0 : 260);
	const leaveMs = $derived(prefersReducedMotion.current ? 0 : 180);
</script>

<div aria-live="polite" class="pointer-events-none fixed inset-x-0 top-3 z-40 flex justify-center">
	{#if busy}
		<div
			in:fly={{ y: -12, duration: enterMs, easing: cubicOut }}
			out:fade={{ duration: leaveMs }}
			data-testid="activity-indicator"
			class="flex items-center gap-2.5 rounded-full bg-card/95 py-2 pr-4 pl-3 text-sm font-medium text-fg shadow-pop ring-1 ring-border-subtle backdrop-blur-sm"
		>
			<span
				aria-hidden="true"
				class="size-4 shrink-0 animate-spin rounded-full border-2 border-primary-soft border-t-primary motion-reduce:animate-none"
			></span>
			{label}
		</div>
	{/if}
</div>
