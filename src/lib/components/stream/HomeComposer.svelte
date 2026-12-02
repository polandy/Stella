<script lang="ts">
	import type { Snippet } from 'svelte';
	import AskComposer from './AskComposer.svelte';
	import Tabs from '#lib/components/ui/Tabs.svelte';
	import { useTranslate } from '#lib/i18n/context.svelte.js';

	/*
	 * Home's composer (docs/dev/02 §2.28.8): with an assistant, two modes under tabs — write a
	 * moment, or ask about the records. Once opened both stay mounted and only the chosen one shows,
	 * so each keeps its own text when the member switches. Editing a kept moment shows only the moment,
	 * and *Ask* waits hidden with its question and answer.
	 */
	interface Props {
		assistant: boolean;
		/** A question from the command palette: opens *Ask* and asks it. */
		asked: string | null;
		autofocus: boolean;
		/** A kept moment is being edited: the moment shows, the tabs wait. */
		editing: boolean;
		moment: Snippet;
	}
	let { assistant, asked, autofocus, editing, moment }: Props = $props();

	const t = useTranslate();
	const MODES = ['moment', 'ask'] as const;
	let chosen = $state<(typeof MODES)[number]>('moment');
	$effect(() => {
		if (asked) chosen = 'ask';
	});
	const shown = $derived(editing ? 'moment' : chosen);
	// *Ask* mounts when first chosen, so a member who only writes meets one composer, not two.
	let opened = $state(false);
	$effect(() => {
		if (shown === 'ask') opened = true;
	});
</script>

{#if assistant}
	{#if !editing}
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
	{/if}
	<div
		id="composer-panel"
		role={editing ? undefined : 'tabpanel'}
		aria-labelledby={editing ? undefined : `composer-mode-${chosen}`}
	>
		<div hidden={shown !== 'moment'}>{@render moment()}</div>
		{#if opened || shown === 'ask'}
			<div hidden={shown !== 'ask'}>
				<AskComposer {asked} autofocus={autofocus && shown === 'ask'} />
			</div>
		{/if}
	</div>
{:else}
	{@render moment()}
{/if}
