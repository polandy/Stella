<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import type { AskHeld } from './ask-held.svelte.js';
	import AskComposer from './AskComposer.svelte';
	import Tabs from '#lib/components/ui/Tabs.svelte';
	import { useTranslate } from '#lib/i18n/context.svelte.js';

	// Write or *Ask* under tabs (docs/dev/02 §2.28.8), both kept mounted so each keeps its text; editing a kept moment shows only the moment.
	interface Props {
		assistant: boolean;
		/** The chosen tab and *Ask*'s question and answer. */
		ask: AskHeld;
		autofocus: boolean;
		/** A kept moment is being edited: the moment shows, the tabs wait. */
		editing: boolean;
		moment: Snippet;
	}
	let { assistant, ask, autofocus, editing, moment }: Props = $props();

	const t = useTranslate();
	const MODES = ['moment', 'ask'] as const;
	const shown = $derived(editing ? 'moment' : ask.chosen);
	// *Ask* mounts when first chosen, so a member who only writes meets one composer, not two.
	let opened = $state(untrack(() => ask.chosen === 'ask'));
	$effect(() => {
		if (shown === 'ask') opened = true;
	});
</script>

{#if assistant}
	{#if !editing}
		<Tabs
			tabs={MODES}
			chosen={ask.chosen}
			onchoose={(mode) => (ask.chosen = mode)}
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
		aria-labelledby={editing ? undefined : `composer-mode-${ask.chosen}`}
	>
		<div hidden={shown !== 'moment'}>{@render moment()}</div>
		{#if opened || shown === 'ask'}
			<div hidden={shown !== 'ask'}>
				<AskComposer held={ask} autofocus={autofocus && shown === 'ask'} />
			</div>
		{/if}
	</div>
{:else}
	{@render moment()}
{/if}
