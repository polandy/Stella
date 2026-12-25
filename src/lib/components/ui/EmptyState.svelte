<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from './Icon.svelte';
	import type { IconName } from './icons';

	// An empty screen as an invitation (docs/dev/05 §5.10); `compact` is the same inside a card that holds other things.
	interface Props {
		icon: IconName;
		title: string;
		hint?: string;
		compact?: boolean;
		/** The title is the page's own `<h1>`, where the empty state is all the screen holds. */
		heading?: boolean;
		/** The action, usually one `Button`. */
		children?: Snippet;
	}
	let { icon, title, hint, compact = false, heading = false, children }: Props = $props();
</script>

{#if compact}
	<div
		class="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-app border border-dashed border-border px-4 py-3"
	>
		<span
			class="grid size-9 shrink-0 place-items-center rounded-full bg-bg-sunken text-fg-subtle"
			aria-hidden="true"
		>
			<Icon name={icon} size={18} strokeWidth={1.5} />
		</span>
		<div class="min-w-0 flex-1 basis-48">
			<p class="text-sm font-medium text-fg">{title}</p>
			{#if hint}<p class="text-sm text-fg-muted">{hint}</p>{/if}
		</div>
		<!-- A label naming somebody may outgrow a phone, so it wraps. -->
		{#if children}<div class="max-w-full [&_.btn]:whitespace-normal!">
				{@render children()}
			</div>{/if}
	</div>
{:else}
	<div
		class="flex flex-col items-center gap-2 rounded-app border border-dashed border-border px-6 py-10 text-center"
	>
		<span
			class="grid size-14 place-items-center rounded-full bg-bg-sunken text-fg-subtle"
			aria-hidden="true"
		>
			<Icon name={icon} size={26} strokeWidth={1.5} />
		</span>
		{#if heading}
			<h1 class="mt-1 font-medium text-fg">{title}</h1>
		{:else}
			<p class="mt-1 font-medium text-fg">{title}</p>
		{/if}
		{#if hint}<p class="max-w-xs text-sm text-fg-muted">{hint}</p>{/if}
		{#if children}<div class="mt-3">{@render children()}</div>{/if}
	</div>
{/if}
