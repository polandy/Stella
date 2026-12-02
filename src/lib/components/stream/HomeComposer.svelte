<script lang="ts">
	import type { Snippet } from 'svelte';
	import AskComposer from './AskComposer.svelte';
	import Tabs from '#lib/components/ui/Tabs.svelte';
	import { useTranslate } from '#lib/i18n/context.svelte.js';

	/*
	 * Home's composer (docs/dev/02 §2.28.8): with an assistant, two modes under tabs — write a
	 * moment, or ask about the records. Both stay mounted and only the chosen one shows, so each
	 * keeps its own text when the member switches.
	 */
	interface Props {
		assistant: boolean;
		/** A question from the command palette: opens *Ask* and asks it. */
		asked: string | null;
		autofocus: boolean;
		moment: Snippet;
	}
	let { assistant, asked, autofocus, moment }: Props = $props();

	const t = useTranslate();
	const MODES = ['moment', 'ask'] as const;
	let chosen = $state<(typeof MODES)[number]>('moment');
	$effect(() => {
		if (asked) chosen = 'ask';
	});
</script>

{#if assistant}
	<Tabs
		tabs={MODES}
		{chosen}
		onchoose={(mode) => (chosen = mode)}
		label={t('assistant.mode.label')}
		idPrefix="composer-mode"
		panel="composer-panel"
		size="small"
		class="mb-2"
		testid="composer-mode"
	>
		{#snippet content(mode)}{t(`assistant.mode.${mode}`)}{/snippet}
	</Tabs>
	<div id="composer-panel" role="tabpanel" aria-labelledby="composer-mode-{chosen}">
		<div hidden={chosen !== 'moment'}>{@render moment()}</div>
		<div hidden={chosen !== 'ask'}>
			<AskComposer {asked} autofocus={autofocus && chosen === 'ask'} />
		</div>
	</div>
{:else}
	{@render moment()}
{/if}
