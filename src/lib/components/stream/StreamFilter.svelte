<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import Button from '#lib/components/ui/Button.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import TagChip from '#lib/components/journal/TagChip.svelte';
	import { TAGS_PAGE } from '#lib/hashtags/hashtags.js';
	import type { KnownTag } from '#lib/hashtags/picker.js';
	import type { TagsNarrowing } from '#lib/hashtags/tag-pages.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import type { MessageKey } from '#lib/i18n/translate.js';
	import {
		isNarrowed,
		NO_FILTER,
		offersMemberChoice,
		STREAM_KINDS,
		streamFilterHref,
		toggleTag,
		withKind,
		withoutTags,
		type StreamFilter,
		type StreamKind
	} from '#lib/stream/filter.js';
	import { filterPill, withoutNarrowed, type NarrowedAxis } from '#lib/stream/filter-pill.js';

	// What, Who and Tags (docs/dev/02 §2.22.2); a moment must carry every chosen tag; plain links, so a filter survives reload and works before hydration.
	interface Props {
		filter: StreamFilter;
		members: readonly { id: string; name: string }[];
		/** The viewer, named *You* among the members. */
		userId: string;
		/** The Tags row's chips, most used first (`homeTagChips`); no row without any. */
		tagChips: readonly KnownTag[];
		/** What the chosen tags narrowed the stream to, or null. */
		tagLine: TagsNarrowing | null;
	}
	let { filter, members, userId, tagChips, tagLine }: Props = $props();

	const t = useI18n().t;

	const KIND_LABEL: Record<StreamKind, MessageKey> = {
		moment: 'home.filter.kind.moment',
		interaction: 'home.filter.kind.interaction',
		relationship: 'home.filter.kind.relationship',
		person: 'home.filter.kind.person',
		circlePhoto: 'home.filter.kind.circlePhoto',
		notice: 'home.filter.kind.notice'
	};
	const filtered = $derived(isNarrowed(filter));
	// The pill's count and highlight, and what stands beside it (docs/dev/05 §5.5).
	const pill = $derived(filterPill(filter));
	function nameOf(narrowed: NarrowedAxis): string {
		if (narrowed.axis === 'kind') return t(KIND_LABEL[narrowed.kind]);
		if (narrowed.axis === 'tag') {
			const i = filter.tags.indexOf(narrowed.tag);
			return `#${tagLine?.names[i] ?? narrowed.tag}`;
		}
		return narrowed.memberId === userId
			? t('home.you')
			: (members.find((member) => member.id === narrowed.memberId)?.name ?? '');
	}

	// From md a choice closes the dialog; the phone's sheet stays open to pick more (docs/dev/05 §5.5).
	const wide = new MediaQuery('(width >= 48rem)');
	let trigger = $state<HTMLButtonElement>();
	let sheet = $state<HTMLDivElement>();
	function closeAfterChoice(event: MouseEvent) {
		const newTab = event.ctrlKey || event.metaKey || event.shiftKey;
		const onLink = event.target instanceof Element && event.target.closest('a') !== null;
		if (!wide.current || newTab || !onLink) return;
		sheet?.hidePopover();
	}
	// A popover does not trap Tab the way a modal dialog does.
	function cycleTab(event: KeyboardEvent) {
		if (event.key !== 'Tab' || !sheet) return;
		const stops = [...sheet.querySelectorAll<HTMLElement>('a[href], button')].filter((stop) =>
			stop.checkVisibility()
		);
		const [from, to] = event.shiftKey ? [stops[0], stops.at(-1)] : [stops.at(-1), stops[0]];
		if (document.activeElement !== from) return;
		event.preventDefault();
		to?.focus();
	}
	// A backdrop click leaves the focus nowhere, so it goes back to the pill.
	function returnFocus(event: ToggleEvent) {
		if (event.newState !== 'closed') return;
		const active = document.activeElement;
		if (!active || active === document.body || sheet?.contains(active)) trigger?.focus();
	}
	const FILTER_SHEET = 'stream-filter-sheet';
	// Whole looks only: a static utility beside a conditional one on the same property loses to stylesheet order.
	const PILL_BASE =
		'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors';
	const PILL = `${PILL_BASE} shrink-0`;
	const PILL_OFF = 'border-border bg-card font-medium text-fg-muted hover:text-fg';
	const PILL_ON = 'border-primary/45 bg-primary-soft font-semibold text-fg';
	const REMOVE_CHIP = `${PILL_BASE} min-w-0 ${PILL_ON} min-h-8 pointer-coarse:min-h-11`;
	const CHIP_ROW = 'flex flex-wrap items-center gap-1';
	const CHIP =
		'rounded-full px-3 py-1 text-sm font-medium text-fg-muted transition-colors hover:text-fg aria-[current=true]:bg-primary-soft aria-[current=true]:font-semibold aria-[current=true]:text-fg';
	// --fg / --fg-muted, as --primary on its tint and --fg-subtle on the ground fall below AA in Latte (docs/dev/05 §5.6).
	const CHIP_ROW_LABEL = 'mr-1 min-w-10 text-sm font-medium text-fg-muted';
</script>

<!-- One Filter pill at every width; a native popover, so it works without script (docs/dev/05 §5.5). -->
<div class="flex min-w-0 items-center gap-2.5 md:justify-end" data-testid="stream-filter-pill">
	{#if pill.narrowedTo.length}
		<ul class="flex min-w-0 flex-wrap justify-end gap-1.5 max-md:hidden">
			{#each pill.narrowedTo as narrowed (JSON.stringify(narrowed))}
				<li class="flex min-w-0">
					<a
						href={streamFilterHref(withoutNarrowed(filter, narrowed))}
						aria-label={t('home.filter.remove', { name: nameOf(narrowed) })}
						class={REMOVE_CHIP}
						data-sveltekit-reset="false"
					>
						<span class="truncate">{nameOf(narrowed)}</span>
						<Icon name="remove" size={14} />
					</a>
				</li>
			{/each}
		</ul>
	{/if}
	<button
		bind:this={trigger}
		type="button"
		popovertarget={FILTER_SHEET}
		aria-label={t('home.filter.pillLabel', { count: pill.count })}
		class="{PILL} {pill.highlighted ? PILL_ON : PILL_OFF} md:min-h-8 md:pointer-coarse:min-h-11"
	>
		<Icon name="filter" size={15} />
		{t('home.filter.pill')}
		{#if pill.count}
			<span
				class="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-primary px-1 text-xs font-bold text-primary-fg tabular-nums"
			>
				{pill.count}
			</span>
		{/if}
	</button>
	{#if pill.narrowedTo.length}
		<span
			class="min-w-0 truncate text-[13px] text-fg-muted md:hidden"
			data-testid="stream-filter-names"
		>
			{pill.narrowedTo.map(nameOf).join(' · ')}
		</span>
	{/if}
</div>
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_interactive_supports_focus -- the click and keys come from the links and buttons inside. -->
<div
	bind:this={sheet}
	id={FILTER_SHEET}
	popover="auto"
	role="dialog"
	aria-labelledby="{FILTER_SHEET}-title"
	data-sveltekit-reset="false"
	onclick={closeAfterChoice}
	onkeydown={cycleTab}
	ontoggle={returnFocus}
	class="inset-x-0 top-auto bottom-0 m-0 max-h-[85dvh] w-full max-w-none overflow-y-auto rounded-t-[20px] bg-bg px-4 pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] text-fg shadow-pop backdrop:bg-bg-sunken/70 backdrop:backdrop-blur-[3px] md:top-0 md:m-auto md:h-fit md:max-w-lg md:rounded-[20px]"
>
	<h2 id="{FILTER_SHEET}-title" class="mb-3 text-base font-semibold">
		{t('home.filter.label')}
	</h2>
	<div class="flex flex-col gap-3">
		{@render filterRows()}
	</div>
	<div class="mt-4 flex items-center justify-between">
		{#if filtered}
			<a href={streamFilterHref(NO_FILTER)} class="text-sm text-link hover:underline">
				{t('home.filter.clear')}
			</a>
		{/if}
		<Button
			variant="secondary"
			class="ml-auto"
			popovertarget={FILTER_SHEET}
			popovertargetaction="hide"
		>
			{t('home.filter.done')}
		</Button>
	</div>
</div>
{#if tagLine}
	<p class="text-sm text-fg-muted" aria-live="polite" data-testid="stream-tag-line">
		{t('journal.tags.filtered', { count: tagLine.count, names: tagLine.names })}<span
			class="mx-1.5"
			aria-hidden="true"
		>
			·
		</span><a
			href={streamFilterHref(withoutTags(filter))}
			class="text-link underline"
			data-sveltekit-reset="false"
		>
			{t('journal.tags.showAll')}
		</a>
	</p>
{/if}

{#snippet filterRows()}
	<div class={CHIP_ROW}>
		<span class={CHIP_ROW_LABEL}>{t('home.filter.kind')}</span>
		{@render chip(t('home.filter.kind.all'), withKind(filter, null), filter.kind === null)}
		{#each STREAM_KINDS as kind (kind)}
			{@render chip(t(KIND_LABEL[kind]), withKind(filter, kind), filter.kind === kind)}
		{/each}
	</div>
	{#if offersMemberChoice(members)}
		<div class={CHIP_ROW}>
			<span class={CHIP_ROW_LABEL}>{t('home.filter.member')}</span>
			{@render chip(
				t('home.filter.member.all'),
				{ ...filter, memberId: null },
				filter.memberId === null
			)}
			{#each members as member (member.id)}
				{@render chip(
					member.id === userId ? t('home.you') : member.name,
					{ ...filter, memberId: member.id },
					filter.memberId === member.id
				)}
			{/each}
		</div>
	{/if}
	{#if tagChips.length}
		<!-- A tag narrows to moments, the only kind that carries one (docs/dev/02 §2.20.2). -->
		<div class="{CHIP_ROW} gap-y-1.5" data-testid="stream-filter-tags">
			<span class={CHIP_ROW_LABEL}>{t('home.filter.tag')}</span>
			{@render chip(t('journal.tags.all'), withoutTags(filter), filter.tags.length === 0)}
			{#each tagChips as tag (tag.key)}
				<TagChip
					{tag}
					href={streamFilterHref(toggleTag(filter, tag.key))}
					current={filter.tags.includes(tag.key)}
				/>
			{/each}
			<!-- Another page, so not the dialog's no-reset. -->
			<a
				href={TAGS_PAGE}
				class="px-2 text-sm font-medium text-link hover:underline"
				data-sveltekit-reset="true"
			>
				{t('journal.tags.allTags')}
			</a>
		</div>
	{/if}
{/snippet}

{#snippet chip(label: string, target: StreamFilter, current: boolean)}
	<a href={streamFilterHref(target)} class={CHIP} aria-current={current ? 'true' : undefined}>
		{label}
	</a>
{/snippet}
