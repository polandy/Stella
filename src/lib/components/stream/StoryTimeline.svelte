<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import InteractionEditor from '#lib/components/person/InteractionEditor.svelte';
	import { EntryEditing } from '#lib/components/journal/entry-editing.svelte.js';
	import JournalEntryEditor from '#lib/components/journal/JournalEntryEditor.svelte';
	import ImmichPhotoTile from '#lib/components/immich/ImmichPhotoTile.svelte';
	import MomentWith from '#lib/components/journal/MomentWith.svelte';
	import { othersThan } from '#lib/story/subjects.js';
	import PrivateMark from '#lib/components/ui/PrivateMark.svelte';
	import Swap from '#lib/components/ui/Swap.svelte';
	import Veil from '#lib/components/ui/Veil.svelte';
	import { contactSectionPath, journalEntryPath } from '#lib/people/sections.js';
	import { dayHeading } from '#lib/dates/labels.js';
	import { occasionLabel, storyGiftLabel } from '#lib/gifts/labels.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { KIND_PRESENTATION } from '#lib/story/interaction-kinds.js';
	import { groupStoryByDay } from '#lib/story/grouping.js';
	import type { SelectablePerson } from '#lib/people/select.js';
	import type {
		StoryCursorView,
		StoryItemView,
		StoryPageView,
		StoryTodoItem
	} from '#lib/story/item.js';
	import { placeholderFor } from '#lib/privacy/veil.js';
	import { useVeil } from '#lib/privacy/veil.svelte.js';
	import { savedMomentAnchor } from '#lib/stream/saved-moment.js';
	import { focusMoment } from '#lib/undo/moment-toast.svelte.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { removalKey as buildKey } from '#lib/undo/keys.js';
	import { removeThroughAction } from '#lib/undo/deferred-removal.js';
	import { submitAction } from '#lib/undo/submit-action.js';
	import { onMount, untrack, type ComponentProps } from 'svelte';

	// A person's story (docs/dev/02 §2.23); older pages come merged server-side and the client only appends them.
	interface Props {
		contactId: string;
		initial: StoryPageView;
		/** Whom else a touchpoint or a moment being corrected can name: everyone visible but this person. */
		candidates: SelectablePerson[] & ComponentProps<typeof JournalEntryEditor>['candidates'];
		/** The household's tags, which a moment being corrected offers as it is typed. */
		tags: ComponentProps<typeof JournalEntryEditor>['tags'];
		/** The household's day, so the day headings say *Today* and leave this year's year off. */
		today: string;
		/** Whether Immich is on the instance, so the editor offers its photos. */
		immichLibrary: boolean;
	}
	let { contactId, initial, candidates, tags, today, immichLibrary }: Props = $props();

	const i18n = useI18n();
	const t = i18n.t;

	// Seeded once per contact: the page keys this on `contactId`, so another person gets fresh state.
	// svelte-ignore state_referenced_locally
	let items = $state<StoryItemView[]>(initial.items);
	// svelte-ignore state_referenced_locally
	let cursor = $state<StoryCursorView | null>(initial.nextCursor);
	let loading = $state(false);
	let failed = $state(false);
	const done = $derived(cursor === null);

	async function loadOlder() {
		if (cursor === null || loading) return;
		loading = true;
		failed = false;
		try {
			const response = await fetch(`/contacts/${contactId}/story`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(cursor)
			});
			if (!response.ok) throw new Error(`Story page failed: ${response.status}`);
			const page: StoryPageView = await response.json();
			items = [...items, ...page.items];
			cursor = page.nextCursor;
		} catch {
			failed = true;
		} finally {
			loading = false;
		}
	}

	// Held for an undo window (docs/dev/02 §2.23): the item leaves at once, the form posts when the window closes.
	const removals = useRemovals();
	const removalKey = (item: StoryItemView) => buildKey(item.kind, item.id);
	const shown = $derived(items.filter((item) => !removals.isPending(removalKey(item))));
	const days = $derived(groupStoryByDay(shown));

	// A gift reads like a touchpoint with `--kind-gift`, the gift's alone since the touchpoint kind went (docs/dev/02 §2.25.4).
	const GIFT_PRESENTATION = {
		given: { label: 'gifts.story.given', icon: 'gift', accent: 'var(--kind-gift)' },
		received: { label: 'gifts.story.received', icon: 'gift', accent: 'var(--kind-gift)' }
	} as const;

	// A to-do ticked off (docs/dev/02 §2.26): the check icon and `--success`, *Done* as its label.
	const TODO_PRESENTATION = {
		label: 'todos.story.done',
		icon: 'done',
		accent: 'var(--success)'
	} as const;

	// An outing idea ticked off (docs/dev/02 §2.27.8): the icon Home gives an outing.
	const PLAN_PRESENTATION = {
		label: 'plans.story.done',
		icon: 'explore',
		accent: 'var(--accent-lavender)'
	} as const;

	// Unticked, a to-do reopens on the card; the box stays checked until Stella has answered.
	let reopeningId = $state<string | null>(null);
	async function reopen(item: StoryTodoItem) {
		reopeningId = item.id;
		const body = new FormData();
		body.set('todoId', item.id);
		try {
			await submitAction(fetch, '?/untickTodo', body);
			items = items.filter((other) => removalKey(other) !== removalKey(item));
			removals.notify(t('todos.story.reopened', { title: item.title }));
		} catch {
			removals.notify(t('errors.todo.couldNotSave'));
		}
		reopeningId = null;
		// the To-dos card is the page's, not ours
		await invalidateAll();
	}

	// One touchpoint or moment is corrected at a time, in its place (docs/dev/02 §2.6, §2.20).
	let editingId = $state<string | null>(null);
	const moments = new EntryEditing({
		removals,
		t,
		contactId: untrack(() => contactId),
		shows: (id) => shown.some((item) => item.kind === 'journal' && item.id === id),
		onOpen: () => (editingId = null)
	});
	onMount(() => moments.listen());
	const isEdited = (item: StoryItemView) =>
		item.kind === 'journal' ? moments.isOn(item.id) : editingId === item.id;

	// A private item's words and photos are veiled (docs/dev/02 §2.10.1); kind, author and day stay readable.
	const veil = useVeil();
	const veilId = (item: StoryItemView) => `${item.kind}:${item.id}`;

	function toggleEditor(item: StoryItemView) {
		if (isEdited(item)) {
			if (item.kind === 'journal') void moments.cancel();
			else editingId = null;
			return;
		}
		if (item.visibility === 'private') veil.revealForEdit(veilId(item));
		if (item.kind === 'journal') return moments.start(item);
		moments.putAway();
		editingId = item.id;
	}

	/** The form action that removes an item, by what kind of thing it is. */
	const removeAction = (item: StoryItemView) =>
		item.kind === 'journal'
			? '?/removeJournalEntry'
			: item.kind === 'todo'
				? '?/removeTodo'
				: '?/removeInteraction';

	// A moment about several people goes from every page, so the toast names them all.
	const removedLabel = (item: StoryItemView) =>
		item.kind === 'journal'
			? item.subjects.length > 1
				? t('journal.removedFor', { names: listOf(item.subjects) })
				: t('story.entryRemoved')
			: item.kind === 'todo'
				? t('todos.removed')
				: t('story.interactionRemoved');

	const listOf = (people: readonly { displayName: string }[]) =>
		new Intl.ListFormat(i18n.intlLocale, { type: 'conjunction' }).format(
			people.map((p) => p.displayName)
		);

	const removeLabel = (item: StoryItemView) =>
		item.kind === 'journal'
			? t('story.removeEntry')
			: item.kind === 'todo'
				? t('todos.remove', { title: item.title })
				: t('story.removeInteraction');

	function deferRemoval(event: SubmitEvent, item: StoryItemView) {
		event.preventDefault();
		const body = new FormData(event.currentTarget as HTMLFormElement);
		const key = removalKey(item);
		if (moments.isOn(item.id)) moments.putAway();
		removals.remove({
			key,
			label: removedLabel(item),
			...(item.kind === 'journal' && { onUndone: () => void focusMoment(item.id) }),
			commit: async () => {
				await removeThroughAction(fetch, removeAction(item), body);
				items = items.filter((other) => removalKey(other) !== key);
				// the hero's "last contact" and the tab counts are the page's, not ours
				await invalidateAll();
			}
		});
	}
</script>

{#snippet removeForm(item: StoryItemView)}
	<form method="POST" action={removeAction(item)} onsubmit={(event) => deferRemoval(event, item)}>
		<!-- The to-do actions name their record as the card's do. -->
		<input type="hidden" name={item.kind === 'todo' ? 'todoId' : 'id'} value={item.id} />
		<Button variant="danger" size="sm" icon="remove" label={removeLabel(item)} />
	</form>
{/snippet}

{#if items.length === 0}
	<!-- One sentence: *Log contact* is already in the card's header (docs/dev/05 §5.5). -->
	<p
		class="rounded-app border border-dashed border-border px-4 py-5 text-center text-sm text-fg-muted"
	>
		{t('story.empty')}
	</p>
{:else}
	<ol class="flex flex-col" data-testid="story-timeline">
		{#each days as group (group.day)}
			<li>
				<div class="flex items-center gap-3 pt-5 pb-2 first:pt-0">
					<h3 class="text-xs font-semibold text-fg-subtle">{dayHeading(i18n, group.day, today)}</h3>
					<span class="h-px flex-1 bg-border-subtle"></span>
				</div>

				<!-- One rail down the day, a dot per thing that happened on it. -->
				<ol class="relative flex flex-col gap-4 border-l border-border-subtle pb-1 pl-4">
					{#each group.items as item (item.kind + item.id)}
						{@const kind =
							item.kind === 'interaction'
								? KIND_PRESENTATION[item.interactionKind]
								: item.kind === 'gift'
									? GIFT_PRESENTATION[item.giftState]
									: item.kind === 'todo'
										? TODO_PRESENTATION
										: item.kind === 'plan'
											? PLAN_PRESENTATION
											: null}
						<li
							data-story-item
							id={item.kind === 'journal' ? savedMomentAnchor(item.id) : undefined}
							tabindex="-1"
							class="group/item relative scroll-mt-20"
						>
							<span
								class="absolute top-1.5 -left-[1.3125rem] size-2.5 rounded-full ring-4 ring-card"
								style="background:{kind ? kind.accent : 'var(--primary)'}"
							></span>
							<div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
								{#if kind}
									<span class="inline-flex items-center gap-1.5 font-semibold text-fg">
										<span style="color:{kind.accent}">
											<Icon name={kind.icon} size={13} />
										</span>{item.kind === 'gift'
											? storyGiftLabel(t, item.giftState, item.giver)
											: t(kind.label)}
									</span>
								{:else}
									<span class="inline-flex items-center gap-1.5 font-semibold text-primary">
										<Icon name="journal" size={13} />{t('story.journal')}
									</span>
								{/if}
								{#if item.author}<span class="text-fg-subtle">
										· {item.author.self ? t('common.you') : item.author.name}
									</span>{/if}
								{#if item.visibility === 'private'}
									<PrivateMark
										veilId={item.kind === 'journal' || item.kind === 'interaction'
											? veilId(item)
											: undefined}
									/>
								{/if}
								<!-- A gift is changed and removed on the Gifts card, where it lives. -->
								{#if ((item.kind === 'interaction' || item.kind === 'journal') && item.editable) || (item.removable && item.kind !== 'todo')}
									<!-- Always on a touch screen, and while the item is edited. -->
									<span
										class="ml-auto inline-flex items-center gap-1 transition-opacity pointer-coarse:gap-4 {isEdited(
											item
										)
											? 'opacity-100'
											: 'opacity-0 group-hover/item:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100'}"
									>
										<!-- Its author's alone (docs/dev/03 §3.7). Online only. -->
										{#if (item.kind === 'interaction' || item.kind === 'journal') && item.editable}
											{@const editLabel =
												item.kind === 'journal' ? t('story.editEntry') : t('story.editInteraction')}
											<Button
												variant="ghost"
												size="sm"
												type="button"
												icon="write"
												label={editLabel}
												title={editLabel}
												aria-expanded={isEdited(item)}
												data-edits={item.id}
												onclick={() => toggleEditor(item)}
											/>
										{/if}
										{#if item.removable}
											{@render removeForm(item)}
										{/if}
									</span>
								{/if}
							</div>

							{#if item.kind === 'journal'}
								<MomentWith others={othersThan(item.subjects, contactId)} />
								<!-- Glides into its editor in place (docs/dev/05 §5.11). -->
								<Swap when={moments.isOn(item.id)}>
									<div class="mt-1">
										{#key moments.current}
											<JournalEntryEditor
												{contactId}
												editing={moments}
												entry={item}
												day={item.day}
												{today}
												{immichLibrary}
												{candidates}
												{tags}
											/>
										{/key}
									</div>
									{#snippet otherwise()}
										<Veil
											id={veilId(item)}
											isPrivate={item.visibility === 'private'}
											label={t('privacy.veil.moment')}
										>
											{#snippet standIn()}
												{#if item.title}
													<p class="mt-1 font-semibold text-fg">{placeholderFor(item.title)}</p>
												{/if}
												<p class="mt-0.5 max-w-[65ch] whitespace-pre-line text-fg">
													{placeholderFor(item.bodyHtml)}
												</p>
												{#if item.photos.length || item.immichPhotos.length}
													<div class="mt-3 flex flex-wrap gap-2">
														{#each [...item.photos, ...item.immichPhotos.map((p) => p.assetId)] as photoId (photoId)}
															<span class="size-20 rounded-control bg-fg-subtle/40"></span>
														{/each}
													</div>
												{/if}
											{/snippet}
											{#if item.title}
												<h4 class="mt-1 font-semibold text-fg">{item.title}</h4>
											{/if}
											<!-- server-rendered, already-safe Markdown (docs/dev/02 §2.5) -->
											<div class="note-body mt-0.5 max-w-[65ch] text-fg">{@html item.bodyHtml}</div>
											{#if item.photos.length || item.immichPhotos.length}
												{@const count = item.photos.length + item.immichPhotos.length}
												<div class="mt-3 flex flex-wrap gap-2">
													{#each item.photos as photoId, index (photoId)}
														<a
															href="/media/{photoId}"
															target="_blank"
															rel="noreferrer"
															class="block overflow-hidden rounded-control"
														>
															<img
																src="/media/{photoId}?thumb"
																alt={t('components.photo.open', { n: index + 1, count })}
																loading="lazy"
																class="size-20 object-cover"
															/>
														</a>
													{/each}
													{#each item.immichPhotos as photo, index (photo.assetId)}
														<ImmichPhotoTile
															{photo}
															alt={t('components.photo.open', {
																n: item.photos.length + index + 1,
																count
															})}
															class="size-20 rounded-app"
														/>
													{/each}
												</div>
											{/if}
										</Veil>
									{/snippet}
								</Swap>
							{:else if item.kind === 'gift'}
								<!-- Links to the card the gift lives on, where it is changed. -->
								<a
									href={contactSectionPath(contactId, 'gifts')}
									class="mt-0.5 block font-medium text-fg hover:underline"
								>
									{item.title}
								</a>
								{#if item.occasion}
									<p class="text-sm text-fg-muted">{occasionLabel(t, item.occasion)}</p>
								{/if}
							{:else if item.kind === 'plan'}
								<!-- Links to the card the idea lives on, and to the moment told of it. -->
								<a
									href={contactSectionPath(contactId, 'plans')}
									class="mt-0.5 block font-medium text-fg hover:underline"
								>
									{item.title}
								</a>
								{#if item.momentId}
									<a
										href={journalEntryPath(contactId, item.momentId)}
										class="inline-flex items-center gap-1 text-sm text-primary hover:underline"
										data-testid="story-plan-moment"
									>
										<Icon name="journal" size={13} />{t('plans.story.moment')}
									</a>
								{/if}
							{:else if item.kind === 'todo'}
								<div class="mt-0.5 flex items-start gap-2">
									<!-- Unchecking reopens the to-do; the box on the right, under the thumb (docs/dev/05 §5.1). -->
									<label
										for="story-todo-{item.id}"
										class="min-w-0 flex-1 cursor-pointer font-medium text-fg"
									>
										{item.title}
									</label>
									<!-- On hover or focus, always on a touch screen — as in the kind line. -->
									<span
										class="shrink-0 opacity-0 transition-opacity group-hover/item:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100"
									>
										{@render removeForm(item)}
									</span>
									<input
										id="story-todo-{item.id}"
										type="checkbox"
										checked
										disabled={reopeningId === item.id}
										aria-label={t('todos.story.reopen', { title: item.title })}
										onchange={() => reopen(item)}
										class="mt-0.5 size-4 shrink-0"
										data-testid="story-todo-reopen"
									/>
								</div>
							{:else}
								<!-- The touchpoint and its editor glide into each other in place (docs/dev/05 §5.11). -->
								<Swap when={editingId === item.id}>
									<InteractionEditor
										{item}
										{contactId}
										{candidates}
										onDone={() => (editingId = null)}
									/>
									{#snippet otherwise()}
										<Veil
											id={veilId(item)}
											isPrivate={item.visibility === 'private' &&
												Boolean(item.title || item.description)}
											label={t('privacy.veil.interaction')}
										>
											{#snippet standIn()}
												{#if item.title}
													<p class="mt-0.5 font-medium text-fg">{placeholderFor(item.title)}</p>
												{/if}
												{#if item.description}
													<p class="mt-1 text-sm whitespace-pre-line text-fg-muted">
														{placeholderFor(item.description)}
													</p>
												{/if}
											{/snippet}
											{#if item.title}<p class="mt-0.5 font-medium text-fg">{item.title}</p>{/if}
											{#if item.description}
												<p class="mt-1 text-sm whitespace-pre-line text-fg-muted">
													{item.description}
												</p>
											{/if}
										</Veil>
										{#if item.participants.length}
											<div class="mt-2 flex flex-wrap gap-1.5">
												{#each item.participants as person (person.contactId)}
													<a
														href="/contacts/{person.contactId}"
														class="inline-flex items-center gap-1.5 rounded-full bg-bg-sunken py-0.5 pr-2.5 pl-1 text-xs text-fg-muted transition-colors hover:text-fg"
													>
														<Avatar id={person.contactId} name={person.displayName} size={18} />
														{person.displayName}
													</a>
												{/each}
											</div>
										{/if}
									{/snippet}
								</Swap>
							{/if}
						</li>
					{/each}
				</ol>
			</li>
		{/each}
	</ol>

	{#if !done}
		<div class="mt-4 flex flex-col items-center gap-2">
			<Button type="button" size="sm" onclick={loadOlder} disabled={loading}>
				{loading ? t('common.loading') : t('story.showEarlier')}
			</Button>
			{#if failed}
				<p class="text-xs text-danger" role="status">
					{t('story.loadFailed')}
				</p>
			{/if}
		</div>
	{/if}
{/if}
