<script lang="ts">
	import Icon from '#lib/components/ui/Icon.svelte';
	import type { IconName } from '#lib/components/ui/icons.js';
	import { FIELD_SELECTOR, firstField } from '#lib/components/ui/first-field.js';
	import { onMount, type Snippet } from 'svelte';
	import { EDIT_FRAME } from '../ui/inputs';

	// A fact edited where it is read (docs/dev/05 §5.5): focus moves in on open; Escape closes and the card hands focus back (WCAG 2.4.3).
	interface Props {
		icon: IconName;
		label: string;
		/** Which fact this edits, for the card's reading and for tests. */
		name: string;
		onclose: () => void;
		/** Off where each item frames itself, as each address does, and the list's actions sit below. */
		framed?: boolean;
		children: Snippet;
	}
	let { icon, label, name, onclose, framed = true, children }: Props = $props();

	let frame = $state<HTMLDivElement>();
	onMount(() => {
		// An editor may name where it starts — past a list of Remove buttons, say.
		const start = frame?.querySelector<HTMLElement>('[data-autofocus]');
		if (start) return start.focus();
		firstField([
			...(frame?.querySelectorAll<HTMLElement & { type?: string; disabled?: boolean }>(
				FIELD_SELECTOR
			) ?? [])
		])?.focus();
	});

	function onKeydown(event: KeyboardEvent) {
		// An Escape a picker inside already used to close its list leaves the editor open.
		if (event.key !== 'Escape' || event.defaultPrevented) return;
		event.preventDefault();
		onclose();
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
	bind:this={frame}
	role="group"
	aria-label={label}
	onkeydown={onKeydown}
	class="col-span-full flex min-w-0 flex-col gap-1.5"
	data-fact-editor={name}
>
	<span class="flex items-center gap-1.5 text-xs text-fg-subtle">
		<Icon name={icon} size={12} />{label}
	</span>
	<div class={framed ? EDIT_FRAME : 'flex flex-col gap-3'}>
		{@render children()}
	</div>
</div>
