<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import type { IconName } from '#lib/components/ui/icons.js';
	import { glide } from '#lib/motion/motion.svelte.js';

	// Open beside the stream from `lg`; below, folded to one line unless `alwaysOpen` (docs/dev/05 §5.5.1).
	interface Props {
		icon: IconName;
		title: string;
		/** The folded line's *3 · Rosa's first steps, 2024* (`railSummary`). */
		summary?: string;
		/** No folded line: heading and body at every width. */
		alwaysOpen?: boolean;
		testid: string;
		children: Snippet;
	}
	let { icon, title, summary, alwaysOpen = false, testid, children }: Props = $props();

	const uid = $props.id();
	let open = $state(false);
</script>

<section data-testid={testid} aria-labelledby="{uid}-title" class="max-lg:px-3.5">
	<h2 id="{uid}-title" class="text-sm font-semibold text-fg">
		<span class="flex items-center gap-2 pb-2 {alwaysOpen ? 'max-lg:pt-3' : 'max-lg:hidden'}">
			<Icon name={icon} size={13} />{title}
		</span>
		{#if !alwaysOpen}
			<button
				type="button"
				class="flex min-h-12 w-full items-center gap-2.5 rounded-app text-left lg:hidden"
				aria-expanded={open}
				aria-controls="{uid}-body"
				onclick={() => (open = !open)}
				data-testid="{testid}-toggle"
			>
				<span class="text-primary"><Icon name={icon} size={16} /></span>
				<span class="text-[15px] font-semibold">{title}</span>
				<span class="min-w-0 flex-1 truncate text-sm font-normal text-fg-muted">
					{#if !open}{summary}{/if}
				</span>
				<span class="text-fg-muted"><Icon name={open ? 'collapse' : 'expand'} size={16} /></span>
			</button>
		{/if}
	</h2>
	<div
		id="{uid}-body"
		class={alwaysOpen || open ? 'max-lg:pb-2' : 'max-lg:hidden'}
		use:glide={{ key: open }}
	>
		{@render children()}
	</div>
</section>
