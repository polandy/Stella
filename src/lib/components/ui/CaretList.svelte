<script lang="ts">
	import type { Snippet } from 'svelte';
	import { listPlacement, type ListPlacement } from '#lib/mentions/picker.js';
	import { listBesideCaret } from '#lib/ui/caret-list.js';
	import { caretBox, visibleBand } from './caret';
	import { browserPage } from './caret-page.svelte';

	// The line of a field the `@` or `#` being typed stands on: its list hangs from it, or stands on it where there is more room above (docs/dev/05 §5.7).
	interface Props {
		/** Fills the width of the box this stands in, which holds the list in. */
		field: HTMLTextAreaElement;
		/** Where the `@` or `#` is in the text. */
		start: number;
		/** What is typed after it: the list is as long as it leaves names. */
		query: string;
		/** The list, handed the classes and the height that place it. */
		children: Snippet<[{ place: string; maxHeight: number }]>;
	}
	let { field, start, query, children }: Props = $props();

	/** Kept between the list and the edge of the screen, the line included. */
	const EDGE_GAP = 12;

	let line: HTMLDivElement | undefined = $state();
	let at = $state({ ...listBesideCaret(0), top: 0, height: 0 });
	let placement: ListPlacement = $state({ side: 'below', maxHeight: Number.POSITIVE_INFINITY });

	// A turned phone or a resized window wraps the text anew.
	let resizes = $state(0);

	$effect(() => {
		void [query, resizes];
		if (!line) return;
		const caret = caretBox(field, start, browserPage);
		at = {
			...listBesideCaret(caret.left),
			top: caret.top,
			height: caret.bottom - caret.top
		};
		const { top } = field.getBoundingClientRect();
		const band = visibleBand(field, browserPage);
		placement = listPlacement(
			{
				above: top + caret.top - band.top - EDGE_GAP,
				below: band.bottom - (top + caret.bottom) - EDGE_GAP
			},
			line.firstElementChild?.scrollHeight ?? 0
		);
	});
</script>

<svelte:window onresize={() => (resizes += 1)} />

<div
	bind:this={line}
	class="pointer-events-none absolute z-20"
	style:left={at.left}
	style:top="{at.top}px"
	style:width={at.width}
	style:height="{at.height}px"
>
	{@render children({
		place: `pointer-events-auto left-0 w-full ${
			placement.side === 'above' ? 'bottom-full mb-1' : 'top-full mt-1'
		}`,
		maxHeight: placement.maxHeight
	})}
</div>
