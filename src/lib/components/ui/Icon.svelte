<script lang="ts">
	import { ICONS, type IconName } from './icons';

	// One icon set (docs/dev/05 §5.10); decorative unless a `label` is passed for an icon-only control.
	interface Props {
		name: IconName;
		/** Pixel size of the square icon. */
		size?: number;
		/** Stroke weight; the default matches body text, 2.2 reads better on large icons. */
		strokeWidth?: number;
		/** Accessible name. Omit for an icon that only decorates a visible label. */
		label?: string;
		class?: string;
	}
	let { name, size = 16, strokeWidth = 1.9, label, class: className = '' }: Props = $props();

	const Glyph = $derived(ICONS[name]);
</script>

{#if label}
	<Glyph {size} {strokeWidth} class="shrink-0 {className}" role="img" aria-label={label} />
{:else}
	<Glyph {size} {strokeWidth} class="shrink-0 {className}" aria-hidden="true" />
{/if}
