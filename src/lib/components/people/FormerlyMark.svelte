<script lang="ts">
	import { useTranslate } from '#lib/i18n/context.svelte.js';

	// *(formerly …)* when a search matched the former name (docs/dev/02 §2.9); nothing otherwise.
	let { name }: { name: string | null | undefined } = $props();
	const t = useTranslate();
</script>

{#if name}<span class="ml-1 text-fg-subtle" data-testid="found-by-former-name">
		{t('components.foundByFormerName', { name })}
	</span>{/if}
