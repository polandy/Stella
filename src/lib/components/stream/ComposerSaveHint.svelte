<script lang="ts">
	import Sentence from '#lib/components/ui/Sentence.svelte';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import { goesTo, type ComposerReading } from '#lib/stream/composer-reading.js';

	// Why Save is off, or else where the moment will go (docs/dev/02 §2.22.1).

	interface Props {
		reading: ComposerReading;
		/** The moment is written on a person's page: it goes to them whoever else it names. */
		anchored: boolean;
		/** Whom a chip chose on Home, ahead of anyone the text mentions. */
		chosen: { id: string; displayName: string } | null;
		/** No room for more than why Save is off. */
		terse?: boolean;
	}
	let { reading, anchored, chosen, terse = false }: Props = $props();

	const t = useTranslate();
	const SAVE_HINTS = {
		writeWhatHappened: 'composer.needText'
	} as const;
	const journals = $derived(goesTo(chosen, reading.referenced));
</script>

<span class="text-xs text-fg-subtle" aria-live="polite">
	<!-- Why Save is off comes first, a shade stronger: it is what stands in the way. -->
	{#if reading.saveHint}
		<span class="text-fg-muted" data-testid="save-hint">
			{reading.saveHint === 'unfitSubject'
				? t('composer.unfitSubject', { name: reading.unfitSubject ?? '' })
				: t(SAVE_HINTS[reading.saveHint])}
		</span>
	{:else if terse || reading.unclear.length}
		<!-- Unclear: the box above asks which one. -->
	{:else if anchored}
		{t('composer.mentionsSomeoneElse')}
	{:else if journals.length}
		<Sentence
			slots={['name']}
			say={(m) =>
				journals.length > 1
					? t('composer.goesToJournalAlso', { name: m.name, count: journals.length - 1 })
					: t('composer.goesToJournal', { name: m.name })}
		>
			{#snippet part()}<b class="font-semibold text-fg-muted">
					{journals[0].displayName}
				</b>{/snippet}
		</Sentence>
	{/if}
</span>
