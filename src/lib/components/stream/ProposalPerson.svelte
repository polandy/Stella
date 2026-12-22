<script lang="ts">
	import Icon from '#lib/components/ui/Icon.svelte';
	import type { PersonChoice } from '#lib/assistant/people.js';
	import { foldName } from '#lib/immich/match.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import type { ComposerCandidate } from '#lib/stream/composer-state.js';

	// Whom a proposal is about, or who gives a gift (docs/dev/02 §2.28.3): a chip, or a question that unfolds in the row so on a phone it grows the sheet.

	interface Props {
		person: PersonChoice;
		/** The shown name of everyone the answer points at. */
		names: Readonly<Record<string, string>>;
		candidates: readonly ComposerCandidate[];
		onsettle: (said: string, id: string) => void;
		/** Given, the question is who gives the gift, and this answers that it is none of the people offered. */
		onnone?: (said: string) => void;
	}
	let { person, names, candidates, onsettle, onnone }: Props = $props();

	const t = useTranslate();
	const uid = $props.id();
	let asking = $state(false);
	let query = $state('');

	const nameOf = (id: string) =>
		names[id] ?? candidates.find((c) => c.id === id)?.displayName ?? id;
	const offered = $derived.by(() => {
		if (person.status !== 'open') return [];
		const folded = foldName(query);
		if (!folded) return person.candidateIds.map((id) => ({ id, name: nameOf(id) }));
		return candidates
			.filter((c) => foldName(c.displayName).includes(folded))
			.slice(0, 6)
			.map((c) => ({ id: c.id, name: c.displayName }));
	});

	const question = $derived(
		person.status === 'known'
			? ''
			: t(onnone ? 'assistant.whoGives' : 'assistant.whoIs', { name: person.said })
	);

	function settle(id: string) {
		if (person.status !== 'open') return;
		onsettle(person.said, id);
		asking = false;
		query = '';
	}
</script>

{#if person.status === 'known'}
	<span
		class="inline-flex max-w-40 items-center truncate rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold text-fg"
		data-proposal-person={person.id}
	>
		{nameOf(person.id)}
	</span>
{:else}
	<button
		type="button"
		onclick={() => (asking = !asking)}
		aria-expanded={asking}
		aria-controls={`${uid}-who`}
		aria-label={question}
		class="inline-flex min-h-6 items-center gap-1 rounded-full border border-dashed border-warning px-2 text-xs font-semibold text-fg hover:bg-warning-soft"
		data-proposal-open={person.said}
		data-proposal-giver={onnone ? '' : undefined}
	>
		<span aria-hidden="true">?</span>{onnone
			? t('gifts.giver.gave.person', { name: person.said })
			: person.said}
	</button>
	{#if asking}
		<div
			id={`${uid}-who`}
			class="mt-2 flex basis-full flex-col gap-1 rounded-app border border-border bg-bg p-2"
		>
			<p class="text-xs font-semibold text-fg-muted">{question}</p>
			<input
				type="search"
				bind:value={query}
				placeholder={t('assistant.findPerson')}
				aria-label={t('assistant.findPerson')}
				class="rounded-app border border-border bg-card px-2 py-1 text-sm text-fg outline-none focus:ring-2 focus:ring-primary/40"
			/>
			{#each offered as option (option.id)}
				<button
					type="button"
					onclick={() => settle(option.id)}
					class="flex min-h-8 items-center gap-2 rounded-app px-2 text-left text-sm text-fg hover:bg-primary-soft"
				>
					<Icon name="people" size={14} />{option.name}
				</button>
			{:else}
				{#if query.trim()}
					<p class="px-2 text-sm text-fg-muted">{t('assistant.noMatch')}</p>
				{/if}
			{/each}
			{#if onnone}
				<button
					type="button"
					onclick={() => onnone(person.said)}
					class="flex min-h-8 items-center gap-2 rounded-app px-2 text-left text-sm text-fg-muted hover:bg-primary-soft"
				>
					<Icon name="remove" size={14} />{t('assistant.noneOfThese')}
				</button>
			{/if}
		</div>
	{/if}
{/if}
