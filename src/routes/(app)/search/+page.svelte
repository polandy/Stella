<script lang="ts">
	import { FIELD } from '#lib/components/ui/field.js';
	import FoundTextLine from '#lib/components/people/FoundTextLine.svelte';
	import FormerlyMark from '#lib/components/people/FormerlyMark.svelte';
	import FoundByJobMark from '#lib/components/people/FoundByJobMark.svelte';
	import JobLine from '#lib/components/people/JobLine.svelte';
	import GiftStateMark from '#lib/components/person/GiftStateMark.svelte';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import PrivateMark from '#lib/components/ui/PrivateMark.svelte';
	import Veil from '#lib/components/ui/Veil.svelte';
	import { stateLabel } from '#lib/gifts/labels.js';
	import { tagPageHref } from '#lib/hashtags/hashtags.js';
	import { searchTagHead } from '#lib/hashtags/tag-pages.js';
	import { newPersonHref } from '#lib/people/new-person.js';
	import { contactSectionPath, journalEntryHref } from '#lib/people/sections.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { useVeil } from '#lib/privacy/veil.svelte.js';
	import type { Visibility } from '#lib/server/access/visibility.js';
	import type { FoundContact } from '#lib/server/domain/search/search.js';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const i18n = useI18n();
	const t = i18n.t;
	const veil = useVeil();
	const hasQuery = $derived(data.q.length > 0);
	const byNameContacts = $derived(data.results.contacts.filter((c) => c.byName));
	const inDetailsContacts = $derived(data.results.contacts.filter((c) => !c.byName));
	const total = $derived(
		data.results.contacts.length +
			data.results.notes.length +
			data.results.gifts.length +
			data.results.todos.length +
			data.results.plans.length +
			data.results.moments.length +
			data.results.stock.length
	);

	/** A moment opens on its own entry; found by a tag, in the journal filtered by it (docs/dev/02 §2.20.2). */
	function momentHref(contactId: string, entryId: string): string {
		return journalEntryHref(contactId, entryId, data.results.tag ?? undefined);
	}

	/** A `#tag` query's moments head with the tag's own page (docs/dev/02 §2.9). */
	const tagHead = $derived(
		searchTagHead(data.results.tag, data.entryTags, data.results.moments.length)
	);

	function shortDate(iso: string): string {
		const [y, m, d] = iso.split('-').map(Number);
		return new Date(y, m - 1, d).toLocaleDateString(i18n.intlLocale, {
			day: 'numeric',
			month: 'short',
			year: 'numeric'
		});
	}
</script>

{#snippet marks(hit: { visibility: Visibility; hiddenFromPerson?: boolean; contactName: string })}
	{#if hit.visibility === 'private'}<PrivateMark class="text-xs" />{/if}
	{#if hit.hiddenFromPerson}
		<Icon name="surprise" size={12} label={t('gifts.surprise.inline', { name: hit.contactName })} />
	{/if}
{/snippet}

{#snippet personRow(c: FoundContact)}
	<li>
		<a
			href="/contacts/{c.id}"
			class="flex items-center gap-3 rounded-app px-3 py-2 transition-colors hover:bg-card hover:shadow-card"
		>
			<Avatar id={c.id} name={c.displayName} avatarPhotoId={c.avatarPhotoId} size={32} />
			<span class="flex min-w-0 flex-col">
				<span class="flex min-w-0 items-center gap-1">
					<span class="shrink-0 text-fg">
						{c.displayName}<FormerlyMark name={c.formerly} /><FoundByJobMark found={c.foundByJob} />
					</span>
					{#if !c.foundText && c.description}<span class="truncate text-sm text-fg-muted">
							· {c.description}
						</span>{/if}
				</span>
				{#if c.foundText}<FoundTextLine found={c.foundText} />{/if}
				<!-- The job gets its own line under the name and description (docs/dev/02 §2.9). -->
				<JobLine job={c} />
			</span>
		</a>
	</li>
{/snippet}

<svelte:head><title>{t('common.pageTitle', { page: t('search.title') })}</title></svelte:head>

<main class="mx-auto flex w-full max-w-reading flex-col gap-6 px-4 py-6 md:px-6 md:py-10">
	<h1 class="text-2xl font-semibold text-fg">{t('search.title')}</h1>

	<form method="GET" class="flex gap-2">
		<input
			type="search"
			name="q"
			value={data.q}
			placeholder={t('search.placeholder')}
			aria-label={t('search.title')}
			class="{FIELD} flex-1 px-4 py-2.5"
		/>
		<Button variant="primary">{t('common.search')}</Button>
	</form>

	{#if hasQuery}
		{#if total === 0 && data.results.tag}
			<EmptyState
				icon="search"
				title={t('search.tagNone', { tag: data.q.trim().slice(1) })}
				hint={t('search.tagNoneHint')}
			/>
		{:else if total === 0}
			<!-- Nobody found is usually somebody new: the query is already their name. -->
			<EmptyState
				icon="search"
				title={t('search.noResults', { query: data.q })}
				hint={t('search.noResultsHint')}
			>
				<Button variant="primary" icon="add" href={newPersonHref({ name: data.q })}>
					{t('contacts.addNamed', { name: data.q })}
				</Button>
			</EmptyState>
		{:else}
			{#if data.results.contacts.length > 0}
				<section class="flex flex-col gap-1">
					<h2 class="text-sm font-medium text-fg-muted">
						{t('search.people')}
						<span class="font-normal" data-testid="search-count">
							{data.results.contacts.length}
						</span>
					</h2>
					{#if byNameContacts.length > 0}
						<ul class="flex flex-col gap-1">
							{#each byNameContacts as c (c.id)}
								{@render personRow(c)}
							{/each}
						</ul>
					{/if}
					{#if inDetailsContacts.length > 0}
						<h3 class="px-3 pt-2 text-xs font-medium text-fg-muted">
							{t('components.foundInDetails')}
						</h3>
						<ul class="flex flex-col gap-1" data-testid="search-in-details">
							{#each inDetailsContacts as c (c.id)}
								{@render personRow(c)}
							{/each}
						</ul>
					{/if}
				</section>
			{/if}

			{#if data.results.notes.length > 0}
				<section class="flex flex-col gap-1">
					<h2 class="text-sm font-medium text-fg-muted">
						{t('search.notes')}
						<span class="font-normal" data-testid="search-count">{data.results.notes.length}</span>
					</h2>
					<ul class="flex flex-col gap-1">
						{#each data.results.notes as n (n.noteId)}
							<li>
								<a
									href="/contacts/{n.contactId}"
									class="flex flex-col rounded-app border border-transparent px-3 py-2 hover:border-border hover:bg-card"
								>
									<span class="flex flex-wrap items-center gap-x-2 text-sm text-fg-muted">
										<span>
											{#if n.title && !(n.visibility === 'private' && veil.isVeiled(`note:${n.noteId}`))}{n.title}
												·
											{/if}{t('search.noteOn', { name: n.contactName })}
										</span>
										{#if n.visibility === 'private'}<PrivateMark class="text-xs" />{/if}
									</span>
									<!-- Search finds private words, it is the author's search; they stay blurred (docs/dev/02 §2.10.1). -->
									<Veil
										id="note:{n.noteId}"
										isPrivate={n.visibility === 'private'}
										label={t('privacy.veil.note')}
										text={n.snippet}
										textClass="truncate text-fg"
										passive
									>
										<span class="block truncate text-fg">{n.snippet}</span>
									</Veil>
								</a>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			{#if data.results.gifts.length > 0}
				<!-- A gift leads to the card it lives on, not just the person (docs/dev/02 §2.25.5). -->
				<section class="flex flex-col gap-1">
					<h2 class="text-sm font-medium text-fg-muted">
						{t('search.gifts')}
						<span class="font-normal" data-testid="search-count">{data.results.gifts.length}</span>
					</h2>
					<ul class="flex flex-col gap-1">
						{#each data.results.gifts as g (g.giftId)}
							<li>
								<a
									href={contactSectionPath(g.contactId, 'gifts')}
									class="flex items-center gap-3 rounded-app border border-transparent px-3 py-2 hover:border-border hover:bg-card"
								>
									<GiftStateMark state={g.state} />
									<span class="flex min-w-0 flex-col">
										<span class="break-words text-fg">{g.title}</span>
										<!-- Wraps rather than truncates: the day it was given is the point. -->
										<span class="text-sm text-fg-muted">
											{t('search.giftFor', { name: g.contactName })} · {stateLabel(i18n, g)}
											{@render marks(g)}
										</span>
									</span>
								</a>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			{#if data.results.stock.length > 0}
				<!-- A stock item lives on the stock page, not with a person (docs/dev/02 §2.25.17). -->
				<section class="flex flex-col gap-1" data-testid="search-stock">
					<h2 class="text-sm font-medium text-fg-muted">
						{t('search.stock')}
						<span class="font-normal" data-testid="search-count">{data.results.stock.length}</span>
					</h2>
					<ul class="flex flex-col gap-1">
						{#each data.results.stock as s (s.stockItemId)}
							<li>
								<a
									href="/gifts/stock"
									class="flex items-center gap-3 rounded-app border border-transparent px-3 py-2 hover:border-border hover:bg-card"
								>
									<Icon name="stored" size={16} class="shrink-0 text-fg-subtle" />
									<span class="flex min-w-0 flex-col">
										<span class="break-words text-fg">{s.title}</span>
										<span class="text-sm text-fg-muted">
											{t('gifts.stock.free', { count: s.free })}{#if s.storedAt}
												· {s.storedAt}{/if}
											{#if s.visibility === 'private'}<PrivateMark class="text-xs" />{/if}
										</span>
									</span>
								</a>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			{#if data.results.todos.length > 0}
				<!-- A done to-do is still found, marked done (docs/dev/02 §2.9, §2.26.6). -->
				<section class="flex flex-col gap-1" data-testid="search-todos">
					<h2 class="text-sm font-medium text-fg-muted">
						{t('search.todos')}
						<span class="font-normal" data-testid="search-count">{data.results.todos.length}</span>
					</h2>
					<ul class="flex flex-col gap-1">
						{#each data.results.todos as todo (todo.todoId)}
							<li>
								<a
									href={contactSectionPath(todo.contactId, 'todos')}
									class="flex items-center gap-3 rounded-app border border-transparent px-3 py-2 hover:border-border hover:bg-card"
								>
									<span class="shrink-0 {todo.done ? 'text-success-text' : 'text-fg-muted'}">
										<Icon name={todo.done ? 'done' : 'todo'} size={16} />
									</span>
									<span class="flex min-w-0 flex-col">
										<span
											class="break-words {todo.done ? 'text-fg-muted line-through' : 'text-fg'}"
										>
											{todo.title}
										</span>
										<span class="text-sm text-fg-muted">
											{[
												t('search.todoFor', { name: todo.contactName }),
												todo.done &&
													[t('search.todoDone'), todo.doneOn && shortDate(todo.doneOn)]
														.filter(Boolean)
														.join(' ')
											]
												.filter(Boolean)
												.join(' · ')}
											{@render marks(todo)}
										</span>
									</span>
								</a>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			{#if data.results.plans.length > 0}
				<!-- An outing idea leads to its card; a done one is still found, marked done (docs/dev/02 §2.27.10). -->
				<section class="flex flex-col gap-1" data-testid="search-plans">
					<h2 class="text-sm font-medium text-fg-muted">
						{t('search.plans')}
						<span class="font-normal" data-testid="search-count">{data.results.plans.length}</span>
					</h2>
					<ul class="flex flex-col gap-1">
						{#each data.results.plans as plan (plan.planId)}
							<li>
								<a
									href={contactSectionPath(plan.contactId, 'plans')}
									class="flex items-center gap-3 rounded-app border border-transparent px-3 py-2 hover:border-border hover:bg-card"
								>
									<span class="shrink-0 {plan.done ? 'text-success-text' : 'text-fg-muted'}">
										<Icon name={plan.done ? 'done' : 'explore'} size={16} />
									</span>
									<span class="flex min-w-0 flex-col">
										<span class="break-words {plan.done ? 'text-fg-muted' : 'text-fg'}">
											{plan.title}
										</span>
										<span class="text-sm text-fg-muted">
											{[
												t('search.planWith', { name: plan.contactName }),
												plan.done &&
													[t('search.planDone'), plan.doneOn && shortDate(plan.doneOn)]
														.filter(Boolean)
														.join(' ')
											]
												.filter(Boolean)
												.join(' · ')}
											{@render marks(plan)}
										</span>
									</span>
								</a>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			{#if data.results.moments.length > 0}
				<section class="flex flex-col gap-1">
					<h2 class="text-sm font-medium text-fg-muted">
						{t('search.moments')}
						<span class="font-normal" data-testid="search-count">
							{data.results.moments.length}
						</span>
					</h2>
					{#if tagHead}
						<a
							href={tagPageHref(tagHead.key)}
							class="flex items-center justify-between gap-2 rounded-app border border-border bg-card px-3 py-2 text-sm font-medium text-fg hover:border-primary/45"
							data-testid="search-tag-page"
						>
							{t('search.tagAll', { count: tagHead.count, tag: tagHead.name })}
							<Icon name="forward" size={16} />
						</a>
					{/if}
					<ul class="flex flex-col gap-1">
						{#each data.results.moments as m (m.entryId)}
							<li>
								<a
									href={momentHref(m.contactId, m.entryId)}
									class="flex flex-col rounded-app border border-transparent px-3 py-2 hover:border-border hover:bg-card"
								>
									<span class="flex flex-wrap items-center gap-x-2 text-sm text-fg-muted">
										<span>
											{#if m.title && !(m.visibility === 'private' && veil.isVeiled(`journal:${m.entryId}`))}{m.title}
												·
											{/if}{t('search.momentOn', {
												date: shortDate(m.entryDate),
												name: new Intl.ListFormat(i18n.intlLocale, { type: 'conjunction' }).format([
													m.contactName,
													...m.otherNames
												])
											})}
										</span>
										{#if m.visibility === 'private'}<PrivateMark class="text-xs" />{/if}
									</span>
									<!-- Private words stay blurred on the author's own search, as a note's do. -->
									<Veil
										id="journal:{m.entryId}"
										isPrivate={m.visibility === 'private'}
										label={t('privacy.veil.moment')}
										text={m.snippet}
										textClass="truncate text-fg"
										passive
									>
										<span class="block truncate text-fg">{m.snippet}</span>
									</Veil>
								</a>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
		{/if}
	{:else}
		<p class="text-fg-subtle">{t('search.prompt')}</p>
	{/if}
</main>
