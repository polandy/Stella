<script lang="ts">
	import Icon from '#lib/components/ui/Icon.svelte';
	import type { PersonChoice } from '#lib/assistant/people.js';
	import { foldName } from '#lib/immich/match.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import type { ComposerCandidate } from '#lib/stream/composer-state.js';

	/*
	 * Whom a proposal is about (docs/dev/02 §2.28.3): a settled person as a chip, an open one as a
	 * question. Asked, it unfolds in the row rather than floating over it, so on a phone it grows
	 * the sheet: the people the name could be first, then a search over everyone the member sees.
	 */

	interface Props {
		person: PersonChoice;
		/** The shown name of everyone the answer points at. */
		names: Readonly<Record<string, string>>;
		candidates: readonly ComposerCandidate[];
		onsettle: (said: string, id: string) => void;
	}
	let { person, names, candidates, onsettle }: Props = $props();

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
		aria-label={t('assistant.whoIs', { name: person.said })}
		class="inline-flex min-h-6 items-center gap-1 rounded-full border border-dashed border-warning px-2 text-xs font-semibold text-fg hover:bg-warning-soft"
		data-proposal-open={person.said}
	>
		<span aria-hidden="true">?</span>{person.said}
	</button>
	{#if asking}
		<div
			id={`${uid}-who`}
			class="mt-2 flex basis-full flex-col gap-1 rounded-app border border-border bg-bg p-2"
		>
			<p class="text-xs font-semibold text-fg-muted">
				{t('assistant.whoIs', { name: person.said })}
			</p>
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
		</div>
	{/if}
{/if}
