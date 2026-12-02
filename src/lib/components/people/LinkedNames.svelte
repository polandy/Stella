<script lang="ts">
	import type { Segment } from '#lib/i18n/linked.js';

	// Names underlined in the text's colour with a `fg-subtle` rule, not link blue, so a row of names still reads as a sentence (docs/dev/05 §5.4).
	let { segments }: { segments: readonly Segment[] } = $props();
</script>

{#each segments as segment}{#if 'person' in segment}<a
			href="/contacts/{segment.person.id}"
			class="underline decoration-fg-subtle underline-offset-2 hover:text-primary hover:decoration-primary"
		>
			{segment.person.name}
		</a>{:else}{segment.text}{/if}{/each}
