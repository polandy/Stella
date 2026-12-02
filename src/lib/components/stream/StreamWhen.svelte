<script lang="ts">
	import type { StreamTime } from '#lib/stream/days.js';

	// `streamTime` decides; the full date and time are the tooltip (docs/dev/02 §2.22.2).
	let { time }: { time: StreamTime } = $props();
</script>

{#if time.label}
	<time
		datetime={time.datetime}
		title={time.title}
		class="ml-auto text-xs whitespace-nowrap text-fg-subtle tabular-nums"
	>
		{time.label}
	</time>
{/if}
