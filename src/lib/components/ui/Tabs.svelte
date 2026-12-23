<script lang="ts" generics="T extends string">
	import type { Snippet } from 'svelte';
	import { tabAfterKey } from '#lib/ui/tabs.js';

	// ARIA tabs (docs/dev/05 §5.7): arrows move, only the chosen one is a Tab stop; the caller's panel is labelled by `${idPrefix}-${chosen}`.
	interface Props {
		tabs: readonly T[];
		chosen: T;
		onchoose: (tab: T) => void;
		/** What a screen reader hears for the whole list. */
		label: string;
		/** Each tab's id is `${idPrefix}-${tab}`, for the panel's `aria-labelledby`. */
		idPrefix: string;
		/** The id of the panel the tabs control. */
		panel: string;
		/** What a tab shows: its name, its count included. */
		content: Snippet<[T]>;
		/** A tab that is a page of its own: a link there, which arrows still reach through `onchoose`. */
		href?: (tab: T) => string | null;
		/** `small` sits inside a card's header row. */
		size?: 'small' | 'normal';
		class?: string;
		/** Extra classes on every tab. */
		itemClass?: string;
		testid?: string;
	}
	let {
		tabs,
		chosen,
		onchoose,
		label,
		idPrefix,
		panel,
		content,
		href,
		size = 'normal',
		class: extra = '',
		itemClass = '',
		testid
	}: Props = $props();

	function step(event: KeyboardEvent) {
		const next = tabAfterKey(tabs, chosen, event.key);
		if (next === null) return;
		event.preventDefault();
		onchoose(next);
		document.getElementById(`${idPrefix}-${next}`)?.focus();
	}
</script>

<div
	role="tablist"
	aria-label={label}
	tabindex="-1"
	class={[
		'flex w-fit max-w-full rounded-full bg-bg-sunken',
		size === 'small' ? 'gap-0.5 p-0.5' : 'gap-1 p-1',
		extra
	]}
	onkeydown={step}
	data-testid={testid}
>
	{#each tabs as which (which)}
		{@const link = href?.(which) ?? null}
		{@const look = [
			'rounded-full whitespace-nowrap text-fg-muted transition-colors hover:text-fg aria-selected:bg-card aria-selected:font-medium aria-selected:text-fg aria-selected:shadow-card',
			size === 'small' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-1.5 text-sm',
			itemClass
		]}
		{#if link === null}
			<button
				type="button"
				role="tab"
				id="{idPrefix}-{which}"
				aria-selected={chosen === which}
				aria-controls={panel}
				tabindex={chosen === which ? 0 : -1}
				onclick={() => onchoose(which)}
				class={look}
			>
				{@render content(which)}
			</button>
		{:else}
			<a
				href={link}
				role="tab"
				id="{idPrefix}-{which}"
				aria-selected={chosen === which}
				tabindex={chosen === which ? 0 : -1}
				class={look}
			>
				{@render content(which)}
			</a>
		{/if}
	{/each}
</div>
