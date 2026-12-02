<script lang="ts">
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import type { NamesakeAfterNaming } from '#lib/surnames/namesakes.js';

	// Points at the merge on the namesake's page; nothing merges on its own (docs/dev/02 §2.2.4.4).
	let { hints }: { hints: readonly NamesakeAfterNaming[] } = $props();
	const t = useTranslate();
</script>

{#if hints.length > 0}
	<ul
		class="flex flex-col gap-1 rounded-app bg-primary-soft p-3 text-sm text-fg"
		role="status"
		data-testid="namesake-hints"
	>
		{#each hints as hint (hint.id)}
			<li>
				{t('surnames.namesake', { name: hint.name })} —
				<a
					href="/contacts/{hint.otherId}?merge={hint.id}#merge"
					class="font-medium text-link hover:underline"
				>
					{t('surnames.namesakeAsk')}
				</a>
			</li>
		{/each}
	</ul>
{/if}
