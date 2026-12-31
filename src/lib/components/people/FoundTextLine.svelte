<script lang="ts">
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import type { FoundText } from '#lib/people/found-text.js';

	// The words that explain a detail-field match, with the hit in semibold (docs/dev/02 §2.9).
	let { found }: { found: FoundText } = $props();
	const t = useTranslate();
</script>

<span data-testid="found-text" class="block truncate text-sm text-fg-muted">
	<!-- One expression: Svelte trims the space before a block's end. -->
	{#if found.field === 'met'}{`${t('contact.met')}: `}{/if}{found.before}<mark
		class="bg-transparent font-semibold text-fg"
	>
		{found.match}
	</mark>{found.after}
</span>
