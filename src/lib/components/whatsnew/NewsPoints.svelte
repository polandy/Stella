<script lang="ts">
	import type { Point } from '#lib/whatsnew/parse.js';

	// One release's points (docs/dev/09 §9.4), shared by Home's notice and the full list.
	let {
		points,
		detail
	}: {
		points: readonly Point[];
		/** Where the sentence and the place stand beside the title. */
		detail: 'always' | 'wide' | 'never';
	} = $props();
</script>

<ul class="flex flex-col {detail === 'never' ? 'gap-1.5' : 'gap-2 sm:gap-3'}">
	{#each points as point (point.title)}
		<li class="grid grid-cols-[0.5rem_minmax(0,1fr)] gap-3">
			<span
				class="size-2 rounded-full bg-primary {detail === 'never' ? 'mt-1.5' : 'mt-2'}"
				aria-hidden="true"
			></span>
			<div class="min-w-0 wrap-anywhere">
				<p class={detail === 'never' ? 'text-sm text-fg' : 'font-medium text-fg'}>
					{point.title.replace(/\.$/, '')}
				</p>
				{#if detail !== 'never'}
					<div class={detail === 'wide' ? 'max-sm:hidden' : ''}>
						<p class="text-sm text-fg-muted">{point.sentence}</p>
						<p class="text-xs text-fg-muted">{point.place}</p>
					</div>
				{/if}
			</div>
		</li>
	{/each}
</ul>
