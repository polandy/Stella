<script lang="ts">
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import type { Snippet } from 'svelte';

	// Modal, so focus stays inside (docs/dev/05 §5.9); the dialog spans the screen, so it never clips what the panel's pickers open.
	let { onclose, children }: { onclose: () => void; children: Snippet } = $props();

	const t = useTranslate();
</script>

<dialog
	{@attach (sheet: HTMLDialogElement) => sheet.showModal()}
	oncancel={(event) => {
		event.preventDefault();
		onclose();
	}}
	onclick={(event) => event.target === event.currentTarget && onclose()}
	aria-label={t('nav.writeMoment')}
	class="m-0 h-full max-h-full w-full max-w-none overflow-y-auto bg-transparent p-0 pt-10 text-fg backdrop:bg-bg-sunken/70 backdrop:backdrop-blur-sm open:flex open:flex-col [@media(max-height:36rem)]:pt-0"
	data-testid="compose-sheet"
>
	<!-- The padding lives inside, so a tap on the sheet's edge is not a tap on the backdrop. -->
	<div
		class="mt-auto flex min-h-0 flex-col rounded-t-app bg-bg p-3 pb-4 shadow-pop [@media(max-height:36rem)]:shrink-0"
	>
		<div class="mx-auto mb-2 h-1 w-10 rounded-full bg-border"></div>
		{@render children()}
	</div>
</dialog>
