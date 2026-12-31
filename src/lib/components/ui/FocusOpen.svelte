<script lang="ts">
	import Button from './Button.svelte';
	import { useI18n } from '#lib/i18n/context.svelte.js';

	// *Focus*, above a moment's text at the right (docs/dev/05 §5.7); the keys are the `FocusDialog`'s.
	let { onopen, iconOnly = false }: { onopen: () => void; iconOnly?: boolean } = $props();

	const t = useI18n().t;
</script>

{#snippet word()}{t('journal.focus.open')}{/snippet}

<Button
	variant="ghost"
	size="sm"
	type="button"
	icon="enterFullscreen"
	aria-keyshortcuts="Control+Shift+Enter Meta+Shift+Enter"
	title="{t('journal.focus.open')} (⌘/Ctrl + Shift + Enter)"
	onclick={onopen}
	{...iconOnly ? { iconSize: 16, label: t('journal.focus.open') } : { children: word }}
/>
