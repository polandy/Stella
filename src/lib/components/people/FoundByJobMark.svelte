<script lang="ts">
	import { useTranslate } from '#lib/i18n/context.svelte.js';

	// A *Job* tag when only the job matched (docs/dev/02 §2.9); nothing otherwise.
	let { found }: { found: boolean } = $props();
	const t = useTranslate();
</script>

{#if found}<span
		data-testid="found-by-job"
		title={t('components.foundByJobHint')}
		class="ml-1.5 rounded-full bg-primary-soft px-1.5 py-px align-[1px] text-[11px] font-semibold text-primary"
	>
		{t('components.foundByJob')}
	</span>{/if}
