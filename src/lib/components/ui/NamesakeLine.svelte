<script lang="ts">
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import { describeDistinction, type Distinction } from '#lib/people/namesakes.js';

	// What tells a namesake apart (docs/dev/02 §2.2.3): description, else where and when met, else a visible link or circle, else a quiet admission.

	let { distinction }: { distinction: Distinction } = $props();

	const t = useTranslate();
</script>

<span
	data-testid="namesake-line"
	class="block truncate text-xs text-fg-subtle"
	class:italic={distinction.kind === 'nothing'}
>
	{describeDistinction(t, distinction)}
</span>
