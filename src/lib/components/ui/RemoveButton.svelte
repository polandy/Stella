<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import Button from '#lib/components/ui/Button.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import type { IconName } from '#lib/components/ui/icons.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { deferredRemoval } from '#lib/undo/deferred-removal.js';
	import { removalKey, type RemovalKind } from '#lib/undo/keys.js';
	import type { PendingSink } from '#lib/sync/pending-work.js';
	import { neighbourAfterLeaving } from '#lib/ui/focus-return.js';
	import { tick } from 'svelte';

	// Removal with undo (docs/dev/02 §2.23): a real form, so it works without script; the list hides the row whose `removalKey(kind, id)` is pending.
	interface Props {
		/** What is being removed; with `id` it makes the key the surrounding list checks. */
		kind: RemovalKind;
		id: string;
		/** The form action, e.g. `?/removeField`. */
		action: string;
		/** The action's own form fields, e.g. `{ fieldId: f.id }`. */
		fields: Record<string, string>;
		/** The button's accessible name, e.g. "Remove birthday". */
		label: string;
		/** What the toast says, e.g. "Date removed". */
		removed: string;
		/** Says this in words as a quiet link inside a line of text, with `label` as its accessible name. */
		inline?: string;
		/** A bare icon for a chip, where a bordered button would be too much. */
		bare?: boolean;
		/** Says the label in words beside the icon, where a lone × would read as *remove*. */
		spelled?: boolean;
		/** The spelled-out button's icon, where leaving is not removing — e.g. *Moved out*. */
		icon?: IconName;
		/** Counts the commit and its reload, not the undo window, when nothing is on its way yet (docs/dev/05 §5.7). */
		pending?: PendingSink;
		/** Runs as the removal is held, e.g. to close a lightbox the removed thing was open in. */
		onremove?: () => void;
		class?: string;
	}
	let {
		kind,
		id,
		action,
		fields,
		label,
		removed,
		inline,
		bare = false,
		spelled = false,
		icon = 'remove',
		pending,
		onremove,
		class: className = ''
	}: Props = $props();

	const removals = useRemovals();
	const key = $derived(removalKey(kind, id));

	/** Every remove control of a list carries this, so a neighbour can be found by its key. */
	const KEY_ATTRIBUTE = 'data-removal-key';

	function defer(event: SubmitEvent) {
		event.preventDefault();
		const formEl = event.currentTarget as HTMLFormElement;
		const body = new FormData(formEl);
		// Read before the row goes: afterwards there is no list left to read it from.
		const handOff = focusHandOff(formEl);
		removals.remove(
			deferredRemoval(
				{ kind, id, label: removed, action, body },
				{ address: location.href, fetch, reload: invalidateAll, pending }
			)
		);
		onremove?.();
		if (handOff) void tick().then(handOff);
	}

	// From a keyboard only, focus moves to the same control of the next row, the row above, or the heading (WCAG 2.4.3); a pointer press could scroll the page away.
	function focusHandOff(formEl: HTMLFormElement): (() => void) | null {
		const pressed = document.activeElement;
		if (!(pressed instanceof HTMLElement) || !formEl.contains(pressed)) return null;
		if (!pressed.matches(':focus-visible')) return null;
		const scope = formEl.closest<HTMLElement>('section') ?? formEl.closest<HTMLElement>('main');
		if (!scope) return null;
		const rows = [...scope.querySelectorAll<HTMLElement>(`[${KEY_ATTRIBUTE}]`)].map((row) => ({
			key: row.getAttribute(KEY_ATTRIBUTE) ?? '',
			leaving: false
		}));
		const next = neighbourAfterLeaving(rows, key);
		return () => {
			const target = next
				? scope.querySelector<HTMLElement>(`[${KEY_ATTRIBUTE}="${CSS.escape(next)}"] button`)
				: null;
			if (target) return target.focus();
			const heading = scope.querySelector<HTMLElement>('h1, h2, h3');
			if (heading) {
				heading.tabIndex = -1;
				return heading.focus();
			}
			// A folded profile row has no heading of its own, only the button that unfolds it.
			scope.querySelector<HTMLElement>('[data-section-toggle], button[aria-expanded]')?.focus();
		};
	}
</script>

<form method="POST" {action} class={className} onsubmit={defer} data-removal-key={key}>
	{#each Object.entries(fields) as [name, value] (name)}
		<input type="hidden" {name} {value} />
	{/each}
	{#if inline}
		<!-- Its own line height on a touch screen, so a neighbouring link stays its own target (docs/dev/05 §5.9). -->
		<button
			type="submit"
			class="text-link hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-6 pointer-coarse:items-center"
			aria-label={label}
		>
			{inline}
		</button>
	{:else if bare}
		<!-- 24px square at least (WCAG 2.5.8), however small the chip it sits on. -->
		<button
			type="submit"
			class="-my-1 grid size-6 place-items-center rounded-full text-fg-muted transition-colors hover:bg-bg-sunken hover:text-fg"
			aria-label={label}
		>
			<Icon name="remove" size={13} />
		</button>
	{:else if spelled}
		<Button variant="ghost" size="sm" {icon}>{label}</Button>
	{:else}
		<Button variant="danger" size="sm" icon="remove" {label} title={label} />
	{/if}
</form>
