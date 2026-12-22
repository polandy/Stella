<script lang="ts">
	import { useI18n } from '#lib/i18n/context.svelte.js';

	interface Props {
		text: string;
		disabled: boolean;
		onedit: (text: string) => void;
		onsave: () => void;
	}
	let { text, disabled, onedit, onsave }: Props = $props();

	const t = useI18n().t;

	function onkeydown(event: KeyboardEvent) {
		if (event.key !== 'Enter' || event.isComposing) return;
		event.preventDefault();
		onsave();
	}
</script>

<!-- The hidden copy gives the grid cell the height of the wrapped text. -->
<div class="grid min-w-0 grow basis-52 text-sm break-words">
	<span aria-hidden="true" class="invisible col-start-1 row-start-1 min-w-0 whitespace-pre-wrap">
		{text + ' '}
	</span>
	<textarea
		rows="1"
		value={text}
		oninput={(event) => onedit(event.currentTarget.value)}
		{onkeydown}
		enterkeyhint="done"
		aria-label={t('assistant.rowText')}
		{disabled}
		class="col-start-1 row-start-1 min-w-0 resize-none overflow-hidden rounded bg-transparent break-words text-fg outline-none focus:ring-2 focus:ring-primary/40"
	></textarea>
</div>
