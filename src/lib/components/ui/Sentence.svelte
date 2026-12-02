<script lang="ts" generics="Slot extends string">
	import type { Snippet } from 'svelte';
	import { piecesOf } from '#lib/i18n/slots.js';

	// A whole translated sentence whose parts (a name, an icon) the caller styles through `part`.
	let {
		slots,
		say,
		part
	}: {
		slots: readonly Slot[];
		/** Says the message with `marks` where each slot goes. */
		say: (marks: Record<Slot, string>) => string;
		part: Snippet<[Slot]>;
	} = $props();

	const pieces = $derived(piecesOf(slots, say));
</script>

{#each pieces as piece, index (index)}{#if 'slot' in piece}{@render part(
			piece.slot
		)}{:else}{piece.text}{/if}{/each}
