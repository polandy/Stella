<script lang="ts">
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import { FIELD } from '#lib/components/ui/field.js';
	import Icon from '#lib/components/ui/Icon.svelte';
	import { newPersonId, type PersonChoice } from '#lib/assistant/people.js';
	import { foldName } from '#lib/immich/match.js';
	import { mayBeAddedAsNew } from '#lib/assistant/settle.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import { describeDistinction, type Distinction } from '#lib/people/namesakes.js';
	import type { ComposerCandidate } from '#lib/stream/composer-state.js';
	import { tick } from 'svelte';

	// Whom a row is about, or who gives a gift (docs/dev/02 §2.28.3): the button unfolds the same question in the row, so on a phone it grows the sheet.

	interface Props {
		/** Null when the member said nobody offered gives the gift. */
		choice: PersonChoice | null;
		/** `header` names the row's person with a face; `value` is a field's value. */
		variant: 'header' | 'value';
		names: Readonly<Record<string, string>>;
		context: Readonly<Record<string, Distinction>>;
		candidates: readonly ComposerCandidate[];
		disabled: boolean;
		onpick: (id: string) => void;
		/** Given, the question is who gives the gift, and this answers that it is none of the people offered. */
		onnone?: (() => void) | undefined;
		/** Someone who cannot be picked: the gift's recipient, for its giver. */
		exclude?: string | undefined;
		/** Marks a giver for the tests and the styles. */
		giver?: boolean;
		/** Only somebody on record fits, so nobody is offered as new. */
		recordedOnly?: boolean;
	}
	let {
		choice,
		variant,
		names,
		context,
		candidates,
		disabled,
		onpick,
		onnone,
		exclude,
		giver = false,
		recordedOnly = false
	}: Props = $props();

	const t = useTranslate();
	const uid = $props.id();
	let asking = $state(false);
	let searching = $state(false);
	let query = $state('');
	let trigger: HTMLButtonElement | undefined = $state();

	const nameOf = (id: string) =>
		names[id] ?? candidates.find((c) => c.id === id)?.displayName ?? id;
	const lineOf = (id: string) => {
		const line = context[id];
		return line ? describeDistinction(t, line) : null;
	};
	const option = (id: string) => ({
		id,
		name: nameOf(id),
		line: lineOf(id),
		photo: candidates.find((c) => c.id === id)?.avatarPhotoId ?? null
	});
	const offered = $derived((choice?.candidateIds ?? []).filter((id) => id !== exclude).map(option));
	/** With nobody to offer, the search is open at once. */
	const searchOpen = $derived(searching || offered.length === 0);
	const found = $derived.by(() => {
		const folded = foldName(query);
		if (!folded || !searchOpen) return [];
		return candidates
			.filter((c) => foldName(c.displayName).includes(folded))
			.filter((c) => c.id !== exclude && !offered.some((o) => o.id === c.id))
			.slice(0, 6)
			.map((c) => option(c.id));
	});
	const known = $derived(choice?.status === 'known' ? option(choice.id) : null);
	const written = $derived(choice?.status === 'known' ? choice.said : undefined);

	function toggle() {
		asking = !asking;
		searching = false;
		query = '';
	}

	async function close() {
		asking = false;
		await tick();
		trigger?.focus();
	}

	function pick(id: string) {
		onpick(id);
		void close();
	}

	// Escape closes the question, never the sheet around it.
	function onkeydown(event: KeyboardEvent) {
		if (!asking || event.key !== 'Escape') return;
		event.preventDefault();
		event.stopPropagation();
		void close();
	}

	const VALUE =
		'-ml-1 inline-block min-h-6 max-w-full rounded px-1 py-0.5 text-left font-semibold pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:py-3 break-words underline decoration-border-input decoration-dashed underline-offset-4 hover:bg-primary-soft disabled:hover:bg-transparent';
</script>

{#snippet row(person: { id: string; name: string; line: string | null; photo: string | null })}
	<button
		type="button"
		onclick={() => pick(person.id)}
		aria-current={choice?.status === 'known' && choice.id === person.id ? 'true' : undefined}
		class="flex min-h-11 items-center gap-2 rounded-app px-2 py-1 text-left text-sm text-fg hover:bg-primary-soft aria-[current]:bg-primary-soft"
	>
		<span class="flex shrink-0" aria-hidden="true">
			<Avatar id={person.id} name={person.name} avatarPhotoId={person.photo} size={28} />
		</span>
		<span class="min-w-0 break-words">
			{person.name}
			{#if person.line}<span class="block text-xs text-fg-muted">{person.line}</span>{/if}
		</span>
	</button>
{/snippet}

<!-- svelte-ignore a11y_no_static_element_interactions -- it only hears the Escape of what it holds -->
<div class="min-w-0 {variant === 'header' ? 'w-full' : ''}" {onkeydown}>
	{#if choice?.status === 'open'}
		<button
			bind:this={trigger}
			type="button"
			onclick={toggle}
			{disabled}
			aria-expanded={asking}
			aria-controls={`${uid}-who`}
			aria-label={`${t('assistant.who')} ${choice.said}`}
			class="inline-flex min-h-8 max-w-full items-center gap-1 rounded-full border border-dashed border-warning px-3 text-sm font-semibold break-words text-fg hover:bg-warning-soft pointer-coarse:min-h-11"
			data-proposal-open={choice.said}
			data-proposal-giver={giver ? '' : undefined}
		>
			<span aria-hidden="true">?</span>{choice.said}
		</button>
	{:else if variant === 'header' && known}
		<button
			bind:this={trigger}
			type="button"
			onclick={toggle}
			{disabled}
			aria-expanded={asking}
			aria-controls={`${uid}-who`}
			class="flex min-h-6 max-w-full min-w-0 items-center gap-2 rounded-app text-left hover:bg-primary-soft disabled:hover:bg-transparent pointer-coarse:min-h-11"
			data-proposal-person={known.id}
		>
			<span class="flex shrink-0" aria-hidden="true">
				<Avatar id={known.id} name={known.name} avatarPhotoId={known.photo} size={28} />
			</span>
			<span class="min-w-0 break-words">
				<span class="block text-sm leading-tight font-bold">{known.name}</span>
				{#if known.line}<span class="block text-xs text-fg-muted">{known.line}</span>{/if}
				{#if written}
					<span class="block text-xs text-fg-muted">
						{t('assistant.youWrote', { name: written })}
					</span>
				{/if}
			</span>
		</button>
	{:else}
		<button
			bind:this={trigger}
			type="button"
			onclick={toggle}
			{disabled}
			aria-expanded={asking}
			aria-controls={`${uid}-who`}
			class={VALUE}
			data-proposal-from={known?.id}
		>
			{known?.name ?? t('assistant.nobody')}
		</button>
		{#if known?.line}<p class="text-xs text-fg-muted">{known.line}</p>{/if}
		{#if written}
			<p class="text-xs text-fg-muted">{t('assistant.youWrote', { name: written })}</p>
		{/if}
	{/if}

	{#if asking && !disabled}
		<div
			id={`${uid}-who`}
			class="mt-2 flex w-full flex-col gap-1 rounded-app border border-border bg-bg p-2"
		>
			<p class="text-xs font-semibold text-fg-muted">{t('assistant.who')}</p>
			{#each offered as person (person.id)}
				{@render row(person)}
			{/each}
			{#if searchOpen}
				<input
					type="search"
					bind:value={query}
					onkeydown={(event) => event.key === 'Enter' && event.preventDefault()}
					placeholder={t('assistant.findPerson')}
					aria-label={t('assistant.findPerson')}
					class="{FIELD} w-full min-w-0 px-2 py-1 text-base"
				/>
				{#each found as person (person.id)}
					{@render row(person)}
				{:else}
					{#if query.trim()}
						<p class="px-2 text-sm text-fg-muted">{t('assistant.noMatch')}</p>
					{/if}
				{/each}
			{:else}
				<button
					type="button"
					onclick={() => (searching = true)}
					class="flex min-h-11 items-center gap-2 rounded-app px-2 text-left text-sm text-link hover:bg-primary-soft"
				>
					<Icon name="search" size={14} />{t('assistant.findOther')}
				</button>
			{/if}
			{#if choice?.status === 'open' && !recordedOnly && mayBeAddedAsNew(choice)}
				<button
					type="button"
					onclick={() => pick(newPersonId(choice.said))}
					class="flex min-h-11 items-center gap-2 rounded-app px-2 text-left text-sm text-link hover:bg-primary-soft"
				>
					<Icon name="addPerson" size={14} />{t('assistant.addAsNew')}
				</button>
			{/if}
			{#if onnone}
				<button
					type="button"
					onclick={() => {
						onnone();
						void close();
					}}
					class="flex min-h-11 items-center gap-2 rounded-app px-2 text-left text-sm text-fg-muted hover:bg-primary-soft"
				>
					<Icon name="remove" size={14} />{t('assistant.noneOfThese')}
				</button>
			{/if}
		</div>
	{/if}
</div>
