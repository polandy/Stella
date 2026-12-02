<script lang="ts">
	import type { Snippet } from 'svelte';
	import { crossfade, glide } from '#lib/motion/motion.svelte.js';

	// Two alternatives crossfading in one grid cell as the box glides between heights (docs/dev/05 §5.11); the leaving one is inert at once.
	interface Props {
		/** Which alternative shows: `children` when true, `otherwise` when false. */
		when: boolean;
		children: Snippet;
		otherwise?: Snippet;
		/** Classes for the box, e.g. its place in a parent grid. */
		class?: string;
		/** The glide has arrived; `grew` says which way, for a caller that keeps a button in view. */
		onsettled?: (grew: boolean) => void;
		'data-testid'?: string;
	}
	let {
		when,
		children,
		otherwise,
		class: className = '',
		onsettled,
		'data-testid': testId
	}: Props = $props();

	let box: HTMLDivElement | undefined = $state();
	/** The height of the alternative that is arriving — the leaving one is inert already. */
	function target(): number {
		const pane = box?.querySelector<HTMLElement>(
			`:scope > [data-pane="${when ? 'on' : 'off'}"]:not([inert])`
		);
		return pane?.getBoundingClientRect().height ?? 0;
	}
</script>

<div
	bind:this={box}
	class="grid grid-cols-1 {className}"
	use:glide={{ key: when, target, onsettled }}
	data-testid={testId}
>
	{#if when}
		<div class="col-start-1 row-start-1 min-w-0 self-start" data-pane="on" transition:crossfade>
			{@render children()}
		</div>
	{:else if otherwise}
		<div class="col-start-1 row-start-1 min-w-0 self-start" data-pane="off" transition:crossfade>
			{@render otherwise()}
		</div>
	{/if}
</div>
