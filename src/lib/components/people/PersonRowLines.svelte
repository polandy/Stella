<script lang="ts">
	import FormerlyMark from '#lib/components/people/FormerlyMark.svelte';
	import FoundByJobMark from '#lib/components/people/FoundByJobMark.svelte';
	import JobLine from '#lib/components/people/JobLine.svelte';
	import NamesakeLine from '#lib/components/ui/NamesakeLine.svelte';
	import type { PaletteRow } from '#lib/ui/command-palette.js';

	// A person's row in ⌘K and Home's search: the name, then who they are, as the People list says it (docs/dev/02 §2.22.1).

	let { row }: { row: Extract<PaletteRow, { kind: 'person' }> } = $props();
</script>

<span class="min-w-0">
	<span class="block truncate">
		{row.label}<FormerlyMark name={row.formerly} /><FoundByJobMark found={row.foundByJob} />
	</span>
	{#if row.description}
		<span data-testid="person-description" class="block truncate text-xs text-fg-muted">
			{row.description}
		</span>
	{:else if row.distinction}
		<NamesakeLine distinction={row.distinction} />
	{/if}
	<JobLine job={row.job} small />
</span>
