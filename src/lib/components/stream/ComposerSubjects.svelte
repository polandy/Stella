<script lang="ts">
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import PersonSearchSelect from '#lib/components/people/PersonSearchSelect.svelte';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import type { MentionAudience } from '#lib/mentions/audience.js';
	import { nameParts, namesInText } from '#lib/mentions/names-in-text.js';
	import { subjectPool } from '#lib/story/subjects.js';
	import type { ComposerCandidate } from '#lib/stream/composer-state.js';
	import {
		homeOffers,
		journalCount,
		subjectsUnfit,
		type HomeMembers
	} from '#lib/stream/composer-subjects.js';
	import { tick } from 'svelte';

	// Whom the moment is about (docs/dev/02 §2.20.3, §2.22.1); nothing preselected; each further chip posts `subjectIds`, so it reads the same without script.

	type Chip = Pick<ComposerCandidate, 'id' | 'displayName' | 'firstName' | 'avatarPhotoId'>;

	interface Props {
		/** Null on Home while nobody is chosen or named with an @. */
		anchor: Chip | null;
		/** The anchor was chosen by a chip on Home, so a chip takes it out again. */
		anchorChosen: boolean;
		/** On the person's page the line names their journal; on Home the save hint does. */
		onPersonPage: boolean;
		/** The text so far, and whom its @s name, for the suggestions. */
		body: string;
		referencedIds: readonly string[];
		subjectIds: readonly string[];
		candidates: readonly ComposerCandidate[];
		homes: readonly HomeMembers[];
		visibility: MentionAudience;
		onadd: (ids: string[]) => void;
		onremove: (id: string) => void;
	}
	let {
		anchor,
		anchorChosen,
		onPersonPage,
		body,
		referencedIds,
		subjectIds,
		candidates,
		homes,
		visibility,
		onadd,
		onremove
	}: Props = $props();

	const t = useTranslate();
	const uid = $props.id();

	const byId = $derived(new Map(candidates.map((c) => [c.id, c])));
	const chips = $derived(
		subjectIds.flatMap((id) => {
			const person = id === anchor?.id ? undefined : byId.get(id);
			return person ? [person] : [];
		})
	);
	const unfit = $derived(
		new Set(
			subjectsUnfit(
				[...(anchorChosen && anchor ? [anchor.id] : []), ...subjectIds],
				visibility,
				candidates
			).map((c) => c.id)
		)
	);
	const anchorId = $derived(anchor?.id ?? null);
	const offers = $derived(homeOffers(anchorId, subjectIds, visibility, homes, candidates));
	const count = $derived(journalCount(anchorId, subjectIds));
	const firstNames = (people: readonly ComposerCandidate[]) =>
		t('composer.offerNames', { names: people.map((p) => p.firstName ?? p.displayName) });
	const anchorName = $derived(anchor?.firstName ?? anchor?.displayName ?? '');

	let picking = $state(false);
	let pickedIds = $state<string[]>([]);
	const pool = $derived(
		subjectPool([], candidates, visibility).filter(
			(p) => p.id !== anchor?.id && !subjectIds.includes(p.id)
		)
	);
	const suggestions = $derived.by(() => {
		if (onPersonPage) return [];
		const free = new Set(pool.map((p) => p.id));
		const taken = candidates.filter((c) => !free.has(c.id)).map((c) => c.id);
		return namesInText(body, candidates.map(nameParts), [...taken, ...referencedIds]).flatMap(
			(id) => byId.get(id) ?? []
		);
	});
	/** The first name, or the whole one where two suggestions share it. */
	const suggested = (person: ComposerCandidate) => {
		const first = nameParts(person).firstName ?? person.displayName;
		const twice = suggestions.filter((p) => nameParts(p).firstName === first).length > 1;
		return twice ? person.displayName : first;
	};
	const nobody = $derived(
		!anchor && chips.length === 0 && suggestions.length === 0 && referencedIds.length === 0
	);
	const dashed =
		'tap-target inline-flex min-h-6 items-center gap-1 rounded-full border border-dashed border-border px-2 text-fg-muted hover:border-primary hover:text-fg';
	async function openPicker() {
		picking = true;
		await tick();
		document.getElementById(`${uid}-find`)?.focus();
	}
</script>

{#snippet remover(person: Chip)}
	<!-- 24px square (WCAG 2.5.8); the negative margin keeps the chip its own height. -->
	<button
		type="button"
		onclick={() => onremove(person.id)}
		aria-label={t('components.personSearch.remove', { name: person.displayName })}
		class="tap-target -my-1 grid size-6 place-items-center rounded-full text-fg-muted hover:bg-bg hover:text-fg"
	>
		<Icon name="remove" size={12} />
	</button>
{/snippet}

<div class="flex flex-col gap-2 px-3 pt-3 text-xs text-fg-subtle">
	<div class="flex flex-wrap items-center gap-1.5" data-anchor>
		{#if !onPersonPage}
			<span>{t('composer.about')}</span>
			{#if nobody}<span>{t('composer.aboutNobody')}</span>{/if}
		{/if}
		<span role="group" aria-label={t('composer.subjects')} class="contents">
			<!-- Removable only when a chip chose them: a page's person stays, an @ goes with its text. -->
			{#if anchor}
				<span
					class="inline-flex items-center gap-1 rounded-full py-0.5 pl-0.5 font-semibold {unfit.has(
						anchor.id
					)
						? 'bg-bg text-fg-muted'
						: 'bg-primary-soft text-fg'} {anchorChosen ? '' : 'pr-2.5'}"
				>
					<Avatar
						id={anchor.id}
						name={anchor.displayName}
						avatarPhotoId={anchor.avatarPhotoId}
						size={20}
					/>{anchor.displayName}
					{#if unfit.has(anchor.id)}<Icon name="private" size={12} />{/if}
					{#if anchorChosen}{@render remover(anchor)}{/if}
				</span>
			{/if}
			{#each chips as chip (chip.id)}
				<span
					class="inline-flex items-center gap-1 rounded-full py-0.5 pl-0.5 font-semibold {unfit.has(
						chip.id
					)
						? 'bg-bg text-fg-muted'
						: 'bg-primary-soft text-fg'}"
					data-subject={chip.id}
				>
					<Avatar
						id={chip.id}
						name={chip.displayName}
						avatarPhotoId={chip.avatarPhotoId}
						size={20}
					/>{chip.displayName}
					{#if unfit.has(chip.id)}<Icon name="private" size={12} />{/if}
					<input type="hidden" name="subjectIds" value={chip.id} />
					{@render remover(chip)}
				</span>
			{/each}
		</span>
		{#each suggestions as person (person.id)}
			<button
				type="button"
				onclick={() => onadd([person.id])}
				aria-label={t('composer.suggestPerson', { name: person.displayName })}
				class={dashed}
				data-suggestion={person.id}
			>
				<Icon name="add" size={12} />{suggested(person)}
			</button>
		{/each}
		<button
			type="button"
			onclick={openPicker}
			aria-label={t('composer.addSubjectLabel')}
			aria-expanded={picking}
			class={dashed}
		>
			<Icon name="add" size={12} />{t('composer.addSubject')}
		</button>
		{#if count > 1}
			<span>{t('composer.goesToJournals', { count })}</span>
		{:else if onPersonPage}
			<span>{t('composer.anchorGoesTo', { name: anchorName })}</span>
		{/if}
	</div>

	{#each offers as offer (offer.homeId)}
		<p
			class="flex flex-wrap items-center gap-1.5 rounded-control bg-bg px-2 py-1.5"
			data-home-offer
		>
			<Icon name="home" size={14} />
			<button
				type="button"
				onclick={() => onadd(offer.take.map((p) => p.id))}
				aria-label={t('composer.offerTake', { names: firstNames(offer.take) })}
				class="inline-flex min-h-6 items-center gap-1 font-semibold text-link hover:underline"
			>
				<Icon name="add" size={12} />{firstNames(offer.take)}
			</button>
			<span>{t('composer.offerLiveWith', { count: offer.take.length, name: anchorName })}</span>
			{#if offer.privateOnly.length}
				<span class="inline-flex items-center gap-1">
					<Icon name="private" size={12} />{t('composer.privateOnly', {
						names: firstNames(offer.privateOnly)
					})}
				</span>
			{/if}
		</p>
	{/each}

	{#if picking}
		<PersonSearchSelect
			id="{uid}-find"
			people={pool}
			name="subjectPick"
			bind:selectedIds={pickedIds}
			placeholder={t('composer.findPerson')}
			onPick={(person) => {
				onadd([person.id]);
				pickedIds = [];
				picking = false;
			}}
		/>
	{/if}
</div>
