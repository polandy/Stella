<script lang="ts">
	import Icon from '#lib/components/ui/Icon.svelte';
	import type { PersonChoice } from '#lib/assistant/people.js';
	import { foldName } from '#lib/immich/match.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import { describeDistinction, type Distinction } from '#lib/people/namesakes.js';
	import type { ComposerCandidate } from '#lib/stream/composer-state.js';

	// Whom a proposal is about, or who gives a gift (docs/dev/02 §2.28.3): a button either way, whose question unfolds in the row so on a phone it grows the sheet.

	interface Props {
		person: PersonChoice;
		/** The shown name of everyone the answer points at. */
		names: Readonly<Record<string, string>>;
		/** The line that tells a person apart, by id. */
		context: Readonly<Record<string, Distinction>>;
		candidates: readonly ComposerCandidate[];
		onsettle: (id: string) => void;
		/** Given, the question is who gives the gift, and this answers that it is none of the people offered. */
		onnone?: () => void;
		/** Someone who cannot be picked: the gift's recipient, for its giver. */
		exclude?: string | undefined;
		/** Whether the gift has been handed over, which words its giver. */
		given?: boolean;
	}
	let {
		person,
		names,
		context,
		candidates,
		onsettle,
		onnone,
		exclude,
		given = true
	}: Props = $props();

	const t = useTranslate();
	const uid = $props.id();
	let asking = $state(false);
	let searching = $state(false);
	let query = $state('');

	const nameOf = (id: string) =>
		names[id] ?? candidates.find((c) => c.id === id)?.displayName ?? id;
	const lineOf = (id: string) => {
		const line = context[id];
		return line ? describeDistinction(t, line) : null;
	};
	const option = (id: string, name: string) => ({ id, name, line: lineOf(id) });
	const offered = $derived(
		(person.candidateIds ?? []).filter((id) => id !== exclude).map((id) => option(id, nameOf(id)))
	);
	/** With nobody to offer, the search is open at once. */
	const searchOpen = $derived(searching || offered.length === 0);
	const found = $derived.by(() => {
		const folded = foldName(query);
		if (!folded || !searchOpen) return [];
		return candidates
			.filter((c) => foldName(c.displayName).includes(folded))
			.filter((c) => c.id !== exclude && !offered.some((o) => o.id === c.id))
			.slice(0, 6)
			.map((c) => option(c.id, c.displayName));
	});

	const written = $derived(person.status === 'known' ? nameOf(person.id) : person.said);
	const chip = $derived(
		onnone
			? t(given ? 'gifts.giver.gave.person' : 'gifts.giver.gives.person', { name: written })
			: written
	);
	const question = $derived(
		t(onnone ? 'assistant.whoGives' : 'assistant.whoIs', {
			name: person.status === 'known' ? (person.said ?? written) : person.said
		})
	);

	function toggle() {
		asking = !asking;
		searching = false;
		query = '';
	}

	function settle(id: string) {
		onsettle(id);
		asking = false;
	}
</script>

{#snippet row(choice: { id: string; name: string; line: string | null })}
	<button
		type="button"
		onclick={() => settle(choice.id)}
		aria-current={person.status === 'known' && person.id === choice.id ? 'true' : undefined}
		class="flex min-h-8 items-center gap-2 rounded-app px-2 py-1 text-left text-sm text-fg hover:bg-primary-soft aria-[current]:bg-primary-soft"
	>
		<Icon name="people" size={14} class="shrink-0" />
		<span class="min-w-0 break-words">
			{choice.name}
			{#if choice.line}<span class="block text-xs text-fg-muted">{choice.line}</span>{/if}
		</span>
	</button>
{/snippet}

{#if person.status === 'known'}
	<button
		type="button"
		onclick={toggle}
		aria-expanded={asking}
		aria-controls={`${uid}-who`}
		class="flex min-h-8 max-w-full min-w-0 flex-col items-start justify-center rounded-app bg-primary-soft px-2 py-0.5 text-left text-xs break-words text-fg hover:ring-2 hover:ring-primary/40"
		data-proposal-person={onnone ? undefined : person.id}
		data-proposal-from={onnone ? person.id : undefined}
	>
		<span class="font-semibold">{chip}</span>
		{#if lineOf(person.id)}<span class="text-fg-muted">{lineOf(person.id)}</span>{/if}
		{#if person.said}
			<span class="text-fg-muted">{t('assistant.youWrote', { name: person.said })}</span>
		{/if}
	</button>
{:else}
	<button
		type="button"
		onclick={toggle}
		aria-expanded={asking}
		aria-controls={`${uid}-who`}
		aria-label={question}
		class="inline-flex min-h-6 items-center gap-1 rounded-full border border-dashed border-warning px-2 text-xs font-semibold text-fg hover:bg-warning-soft"
		data-proposal-open={person.said}
		data-proposal-giver={onnone ? '' : undefined}
	>
		<span aria-hidden="true">?</span>{chip}
	</button>
{/if}

{#if asking}
	<div
		id={`${uid}-who`}
		class="mt-2 flex basis-full flex-col gap-1 rounded-app border border-border bg-bg p-2"
	>
		<p class="text-xs font-semibold text-fg-muted">{question}</p>
		{#each offered as choice (choice.id)}
			{@render row(choice)}
		{/each}
		{#if searchOpen}
			<input
				type="search"
				bind:value={query}
				placeholder={t('assistant.findPerson')}
				aria-label={t('assistant.findPerson')}
				class="rounded-app border border-border bg-card px-2 py-1 text-sm text-fg outline-none focus:ring-2 focus:ring-primary/40"
			/>
			{#each found as choice (choice.id)}
				{@render row(choice)}
			{:else}
				{#if query.trim()}
					<p class="px-2 text-sm text-fg-muted">{t('assistant.noMatch')}</p>
				{/if}
			{/each}
		{:else}
			<button
				type="button"
				onclick={() => (searching = true)}
				class="flex min-h-8 items-center gap-2 rounded-app px-2 text-left text-sm text-link hover:bg-primary-soft"
			>
				<Icon name="search" size={14} />{t('assistant.findOther')}
			</button>
		{/if}
		{#if onnone}
			<button
				type="button"
				onclick={onnone}
				class="flex min-h-8 items-center gap-2 rounded-app px-2 text-left text-sm text-fg-muted hover:bg-primary-soft"
			>
				<Icon name="remove" size={14} />{t('assistant.noneOfThese')}
			</button>
		{/if}
	</div>
{/if}
