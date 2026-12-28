<script lang="ts">
	import type { Snippet } from 'svelte';
	import Button from './Button.svelte';
	import { useI18n } from '#lib/i18n/context.svelte.js';

	// The top row of a moment's Focus (docs/dev/05 §5.7): *Leave*, and at the right the view's one primary button.
	let { onleave, children }: { onleave: () => void; children: Snippet } = $props();

	const t = useI18n().t;
</script>

<div
	class="flex shrink-0 items-center justify-between gap-2 px-3 py-2 md:px-6 md:py-3"
	data-testid="focus-top"
>
	<Button
		variant="ghost"
		type="button"
		icon="exitFullscreen"
		label={t('journal.focus.leaveLabel')}
		title="{t('journal.focus.leaveLabel')} (Esc)"
		onclick={onleave}
	>
		{t('journal.focus.leave')}
	</Button>
	{@render children()}
</div>
