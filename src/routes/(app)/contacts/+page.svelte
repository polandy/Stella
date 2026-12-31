<script lang="ts">
	import PeopleViewTabs from '#lib/components/people/PeopleViewTabs.svelte';
	import { FIELD_FRAME } from '#lib/components/ui/field.js';
	import FoundTextLine from '#lib/components/people/FoundTextLine.svelte';
	import FormerlyMark from '#lib/components/people/FormerlyMark.svelte';
	import { foundByFormerName } from '#lib/people/former-name.js';
	import { foundText } from '#lib/people/found-text.js';
	import FoundByJobMark from '#lib/components/people/FoundByJobMark.svelte';
	import JobLine from '#lib/components/people/JobLine.svelte';
	import MenuButton from '#lib/components/ui/MenuButton.svelte';
	import { foundByJob } from '#lib/people/job.js';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import { sinceLabel } from '#lib/dates/labels.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { accentChipStyle } from '#lib/design/tokens.js';
	import { groupByLetter, matchesQuery } from '#lib/people/directory.js';
	import { splitByName } from '#lib/people/name-first.js';
	import { newPersonHref } from '#lib/people/new-person.js';
	import LastNameSelectionBar from '#lib/components/surnames/LastNameSelectionBar.svelte';
	import NamesakeHints from '#lib/components/surnames/NamesakeHints.svelte';
	import { reachability } from '#lib/pwa/reachability.svelte.js';
	import { householdSpellings } from '#lib/suggestions/surname-groups.js';
	import { useGivenNames } from '#lib/surnames/given-names.svelte.js';
	import { withGivenNames } from '#lib/surnames/given-names.js';
	import { useHeldNames } from '#lib/surnames/held-names.svelte.js';
	import { namesakesAfterNaming, type NamesakeAfterNaming } from '#lib/surnames/namesakes.js';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const i18n = useI18n();
	const t = i18n.t;

	let query = $state('');

	// A last name given a moment ago is found at once, before its undo window and reload (§2.2.4.4).
	const given = useGivenNames();
	const people = $derived(withGivenNames(data.contacts, given.names, i18n.locale));
	const found = $derived(people.filter((c) => matchesQuery(c, query)));
	// Whom a name explains stands under the letters; the others follow under one heading (docs/dev/02 §2.9).
	const groups = $derived.by(() => {
		const { named, others } = splitByName(found, query);
		const letters = groupByLetter(named);
		if (others.length === 0) return letters;
		const inDetails = groupByLetter(others).flatMap((group) => group.people);
		return [...letters, { letter: t('components.foundInDetails'), people: inDetails }];
	});

	// *Select* (docs/dev/02 §2.2.4.3): everyone means everyone the find field has left on the list.
	let selecting = $state(false);
	let selected = $state<Record<string, boolean>>({});
	const chosen = $derived(found.filter((c) => selected[c.id]));
	const everyoneChosen = $derived(found.length > 0 && chosen.length === found.length);
	const knownSurnames = $derived(
		[...householdSpellings(people.map((c) => c.lastName)).values()].sort((a, b) =>
			a.localeCompare(b)
		)
	);
	const disabled = $derived(!reachability.reachable);
	const names = useHeldNames(() => data.passOn);
	let namesakes = $state<NamesakeAfterNaming[]>([]);
	const held = names.submit((batch) => {
		namesakes = [...namesakes, ...namesakesAfterNaming(data.contacts, batch.ids, batch.lastName)];
	});

	function stopSelecting() {
		selecting = false;
		selected = {};
	}
</script>

<svelte:head><title>{t('contacts.title')}</title></svelte:head>

<main
	class="mx-auto flex w-full max-w-working flex-col gap-5 px-4 py-6 md:px-6 md:py-10"
	class:pb-36={selecting}
>
	<header class="flex items-start gap-3">
		<div class="min-w-0 flex-1">
			<h1 class="text-2xl font-semibold text-fg">
				{data.showArchived ? t('contacts.headingArchived') : t('contacts.heading')}
			</h1>
			<p class="text-sm text-fg-muted">
				{t('contacts.count', { count: data.contacts.length })}{#if data.activeTag}
					{' '}{t('contacts.withThisTag')}{/if}{#if data.showArchived}{t(
						'contacts.archivedSuffix'
					)}{/if}
			</p>
		</div>
		<!-- A phone's top bar has no room for it; from `md` it stands there. -->
		{#if !selecting}
			<span class="md:hidden">
				<Button variant="secondary" size="sm" icon="addPerson" href={newPersonHref()}>
					{t('nav.addPerson')}
				</Button>
			</span>
		{/if}
		<!-- Selecting's one use is setting a last name, so the menu says that. -->
		{#if selecting}
			<Button size="sm" onclick={stopSelecting}>{t('common.cancel')}</Button>
		{:else if !data.showArchived && data.contacts.length > 0}
			<MenuButton label={t('contacts.menu')} align="end" look="button">
				{#snippet trigger()}<Icon name="more" size={18} />{/snippet}
				{#snippet children({ close })}
					<button
						type="button"
						role="menuitem"
						class="flex w-full items-center gap-2 rounded-control px-2.5 py-1.5 text-left text-sm whitespace-nowrap text-fg hover:bg-primary-soft focus-visible:bg-primary-soft"
						onclick={() => (close(), (selecting = true))}
					>
						<Icon name="rename" size={14} />{t('surnames.selectSeveral')}
					</button>
				{/snippet}
			</MenuButton>
		{/if}
	</header>

	<PeopleViewTabs chosen="list" />

	<div
		id="people-view-panel"
		role="tabpanel"
		aria-labelledby="people-view-list"
		class="flex flex-col gap-5"
	>
		<NamesakeHints hints={namesakes} />

		<label class="{FIELD_FRAME} flex items-center gap-2 bg-card px-3 py-2 shadow-card">
			<Icon name="search" size={15} />
			<span class="sr-only">{t('contacts.find')}</span>
			<input
				type="search"
				bind:value={query}
				placeholder={t('contacts.findPlaceholder')}
				autocomplete="off"
				class="min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-subtle"
			/>
		</label>
		<!-- For a screen reader (WCAG 4.1.3): always in the page so it listens before the first keystroke; silent when empty or when "Nobody matches" says it. -->
		<p class="sr-only" aria-live="polite" data-testid="people-match-count">
			{query.trim() !== '' && found.length > 0
				? t('contacts.matchCount', { count: found.length })
				: ''}
		</p>

		{#if data.tags.length > 0 || data.archivedCount > 0}
			<!-- Named so a test asserts the row, not a link name that matches nothing between renders (#101). -->
			<div class="flex flex-wrap items-center gap-2" data-testid="tag-chips">
				<a
					href="/contacts"
					class="rounded-full px-3 py-1 text-sm font-medium transition-colors"
					aria-current={!data.activeTag && !data.showArchived ? 'page' : undefined}
					class:bg-primary-soft={!data.activeTag && !data.showArchived}
					class:text-fg={!data.activeTag && !data.showArchived}
					class:text-fg-muted={data.activeTag || data.showArchived}
				>
					{t('contacts.all')}
				</a>
				{#each data.tags as tag (tag.id)}
					<a
						href="/contacts?tag={tag.id}"
						class="rounded-full px-3 py-1 text-sm font-medium"
						aria-current={data.activeTag === tag.id ? 'page' : undefined}
						style={accentChipStyle(tag.color, { active: data.activeTag === tag.id })}
					>
						{tag.name}
					</a>
				{/each}
				<!-- The archive needs a door, or the only way back is to remember a name. -->
				{#if data.archivedCount > 0}
					<a
						href="/contacts?archived"
						class="ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium transition-colors"
						aria-current={data.showArchived ? 'page' : undefined}
						class:bg-primary-soft={data.showArchived}
						class:text-fg={data.showArchived}
						class:text-fg-muted={!data.showArchived}
					>
						<Icon name="archive" size={13} />{t('contacts.archivedChip', {
							count: data.archivedCount
						})}
					</a>
				{/if}
			</div>
		{/if}

		{#if data.showArchived && data.contacts.length === 0}
			<EmptyState
				icon="archive"
				title={t('contacts.emptyArchive.title')}
				hint={t('contacts.emptyArchive.hint')}
			>
				<Button href="/contacts">{t('contacts.emptyArchive.back')}</Button>
			</EmptyState>
		{:else if data.contacts.length === 0}
			<EmptyState icon="people" title={t('contacts.empty.title')} hint={t('contacts.empty.hint')}>
				<Button variant="primary" icon="add" href="/contacts/new">{t('nav.addPerson')}</Button>
			</EmptyState>
		{:else if found.length === 0}
			<!-- A status, so a screen reader hears the list emptied; the archive offers no new person. -->
			<div role="status">
				{#if data.showArchived}
					<EmptyState icon="search" title={t('contacts.noMatch', { query })} />
				{:else}
					<EmptyState
						icon="search"
						title={t('contacts.noMatch', { query })}
						hint={t('contacts.noMatchHint')}
					>
						<Button variant="primary" icon="add" href={newPersonHref({ name: query })}>
							{t('contacts.addNamed', { name: query.trim() })}
						</Button>
					</EmptyState>
				{/if}
			</div>
		{:else}
			<div class="flex flex-col gap-4" data-testid="people-directory">
				{#each groups as group (group.letter)}
					<section>
						<h2
							class="sticky top-0 z-10 flex items-center gap-3 bg-bg py-1.5 text-xs font-semibold tracking-wider text-fg-muted uppercase"
						>
							{group.letter}<span class="h-px flex-1 bg-border"></span>
						</h2>
						<ul class="flex flex-col">
							{#each group.people as contact (contact.id)}
								{@const since = sinceLabel(i18n, contact.lastTouchedOn, data.today)}
								{@const foundIn = foundText(contact, query)}
								<li class="flex items-center">
									{#if selecting}
										<input
											type="checkbox"
											class="ml-2.5 size-5 shrink-0"
											aria-label={t('surnames.choose', { name: contact.displayName })}
											bind:checked={selected[contact.id]}
										/>
									{/if}
									<!-- While selecting, a tap on the row ticks it rather than leaving the list. -->
									<a
										href="/contacts/{contact.id}"
										onclick={(event) => {
											if (!selecting) return;
											event.preventDefault();
											selected[contact.id] = !selected[contact.id];
										}}
										class="grid min-w-0 flex-1 grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 rounded-app px-2.5 py-2 transition-colors hover:bg-card"
									>
										<Avatar
											id={contact.id}
											name={contact.displayName}
											avatarPhotoId={contact.avatarPhotoId}
											size={36}
										/>
										<span class="min-w-0">
											<span class="flex items-center gap-1.5">
												<span class="truncate font-medium text-fg">
													{contact.displayName}<FormerlyMark
														name={foundByFormerName(contact, query)}
													/><FoundByJobMark found={foundByJob(contact, query)} />
												</span>
												{#if contact.id === data.user.selfContactId}
													<span
														data-testid="self-marker"
														class="rounded-full bg-primary-soft px-1.5 py-0.5 text-xs font-medium text-primary"
													>
														{t('common.you')}
													</span>
												{/if}
												{#if contact.visibility === 'private'}
													<Icon name="private" size={12} />
													<span class="sr-only">{t('contacts.private')}</span>
												{/if}
											</span>
											{#if foundIn}
												<FoundTextLine found={foundIn} />
											{:else if contact.description}
												<span class="block truncate text-sm text-fg-muted">
													{contact.description}
												</span>
											{/if}
											<JobLine job={contact} />
										</span>
										<!-- The "last written about" read leaves archived people out, so nothing is claimed here; a row never written about stays quiet. -->
										{#if data.showArchived}
											<span class="text-xs whitespace-nowrap text-fg-subtle">
												{t('contacts.archived')}
											</span>
										{:else if since}
											<span
												class="text-xs whitespace-nowrap text-fg-muted tabular-nums"
												title={t('contacts.lastWrittenAboutOn', {
													date: contact.lastTouchedOn ?? ''
												})}
											>
												{since}
											</span>
										{/if}
									</a>
								</li>
							{/each}
						</ul>
					</section>
				{/each}
			</div>
		{/if}
	</div>
</main>

{#if selecting}
	<LastNameSelectionBar
		{chosen}
		{everyoneChosen}
		{knownSurnames}
		{held}
		{disabled}
		offlineLine={disabled ? t('surnames.offline') : null}
		ontoggleeveryone={() =>
			(selected = Object.fromEntries(found.map((c) => [c.id, !everyoneChosen])))}
		ondone={stopSelecting}
	/>
{/if}
