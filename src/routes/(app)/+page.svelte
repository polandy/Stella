<script lang="ts">
	import { deviceClock } from '#lib/dates/device-clock.svelte.js';
	import { goto, refreshAll } from '$app/navigation';
	import { page } from '$app/state';
	import { MediaQuery } from 'svelte/reactivity';
	import Button from '#lib/components/ui/Button.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import MomentComposer from '#lib/components/stream/MomentComposer.svelte';
	import { ComposerReturn } from './composer-return.svelte.js';
	import { askedIn } from '#lib/assistant/ask-link.js';
	import StreamNotice from '#lib/components/stream/StreamNotice.svelte';
	import StreamCirclePhoto from '#lib/components/stream/StreamCirclePhoto.svelte';
	import WhatsNewCard from '#lib/components/stream/WhatsNewCard.svelte';
	import { HomeNotice } from './home-notice.svelte.js';
	import { holdsDraft } from '#lib/stream/left-composer.js';
	import { savedMomentAnchor } from '#lib/stream/saved-moment.js';
	import { streamDays, streamTime } from '#lib/stream/days.js';
	import { foldDays } from '#lib/stream/runs.js';
	import { OpenRuns, type LeftRuns } from '#lib/stream/open-runs.svelte.js';
	import { onDestroy, tick } from 'svelte';
	import StreamRun from '#lib/components/stream/StreamRun.svelte';
	import LinkSuggestionHint from '#lib/components/stream/LinkSuggestionHint.svelte';
	import StreamMoment from '#lib/components/stream/StreamMoment.svelte';
	import StreamPersonAdded from '#lib/components/stream/StreamPersonAdded.svelte';
	import StreamInteraction from '#lib/components/stream/StreamInteraction.svelte';
	import StreamRelationship from '#lib/components/stream/StreamRelationship.svelte';
	import ComposeSheet from '#lib/components/stream/ComposeSheet.svelte';
	import { anyAhead } from '#lib/calendar/this-week-items.js';
	import HomeRail from '#lib/components/stream/HomeRail.svelte';
	import AheadDateRow from '#lib/components/coming/AheadDateRow.svelte';
	import KeptList from '#lib/components/pwa/KeptList.svelte';
	import StreamFilter from '#lib/components/stream/StreamFilter.svelte';
	import StreamMore from '#lib/components/stream/StreamMore.svelte';
	import { nextPagesHref } from '#lib/stream/pages.js';
	import { outbox } from '#lib/pwa/outbox.svelte.js';
	import { isKept, type KeptOf } from '#lib/pwa/outbox.js';
	import DeviceUnlockHint from '#lib/components/privacy/DeviceUnlockHint.svelte';
	import WelcomeCard from '#lib/components/stream/WelcomeCard.svelte';
	import { ImmichMemories } from '#lib/components/memories/immich-memories.svelte.js';
	import { todoBand } from '#lib/todos/household.js';
	import { JustDoneTodos } from '#lib/todos/just-done.svelte.js';
	import { keptTicks } from '#lib/todos/kept-ticks.svelte.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { isNarrowed, NO_FILTER, streamFilterHref } from '#lib/stream/filter.js';
	import type { ActionData, PageData, Snapshot } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();
	/** Whom a stream notice may link to: the people this reader can see. */
	const peopleIds = $derived(new Set(data.people.map((p) => p.id)));

	// SvelteKit does not restore `#content`'s scroll on *Back*; the rows are back by then, as the page count is in the URL (docs/dev/02 §2.22.2).
	const scroller = () => document.getElementById('content');
	const back = new ComposerReturn(() => data.user.id);
	const openRuns = new OpenRuns();
	export const snapshot: Snapshot<{ top: number; left: string | null; runs: LeftRuns }> = {
		capture: () => ({
			top: scroller()?.scrollTop ?? 0,
			left: back.capture(),
			runs: openRuns.capture()
		}),
		// The runs open first, so the page is tall enough for the scroll.
		restore: ({ top, left, runs }) => {
			openRuns.restore(runs);
			void back
				.restore(left)
				.then(tick)
				.then(() => scroller()?.scrollTo({ top }));
		}
	};

	const i18n = useI18n();
	const t = i18n.t;

	// The stream by day, read against the clock at the moment it is drawn (docs/dev/02 §2.22.2).
	const stream = $derived.by(() => {
		const now = deviceClock.now();
		return {
			days: streamDays(i18n, data.stream, now, data.timeZone),
			when: (at: number) => streamTime(i18n, at, now, data.timeZone)
		};
	});
	// Under the chip for one of the folded kinds the member asked for exactly those rows.
	const days = $derived(
		data.filter.kind === 'relationship' || data.filter.kind === 'person'
			? stream.days
			: foldDays(stream.days)
	);
	/** Who did what a stream row reports: the actor, or *You*. */
	const who = (item: { mine: boolean; actor: { name: string } }) =>
		item.mine ? t('home.you') : item.actor.name;

	const filtered = $derived(isNarrowed(data.filter));

	// A ticked row stays, struck through, while its toast stands (docs/dev/02 §2.26.6).
	const justDone = new JustDoneTodos<PageData['todos'][number]>(useRemovals());
	const todoRows = $derived(justDone.rows(data.todos));
	const band = $derived(todoBand(todoRows, data.today));
	const ticksKept = $derived(keptTicks());
	// Asked for once Home is drawn; without Immich it stays idle and empty (docs/dev/02 §2.12.1).
	const immichMemories = new ImmichMemories();
	// Read through deriveds, so loading another page of the stream does not ask Immich again.
	const library = $derived(data.immichLibrary);
	const today = $derived(data.today);
	$effect(() => {
		if (!library) return;
		// The teardown forgets the day, so a late answer for it is dropped.
		return immichMemories.load(today);
	});
	const hasMemories = $derived(!data.memories.empty || immichMemories.years.length > 0);
	const hasRail = $derived(anyAhead(data.week, data.plans.asking, todoRows) || hasMemories);

	// On a phone the composer is a sheet opened via `/?compose`, so the open state survives a reload; only one composer is mounted at a time.
	let editing = $state<KeptOf<'moment.capture'> | null>(null);

	// Shallow state needs no round trip, so the pencil still works while Stella is out of reach.
	const phone = new MediaQuery('(width < 48rem)');
	const sheetOpen = $derived(
		(data.compose ||
			page.state.compose === true ||
			page.url.searchParams.has('compose') ||
			editing !== null) &&
			phone.current
	);
	// What an update brought stands from the start of a visit or not at all (docs/dev/09 §9.4).
	const notice = new HomeNotice(
		() => data.whatsNew,
		() => outbox.mine.length > 0 || (back.left !== null && holdsDraft(back.left.state)),
		() => Boolean(form?.momentError)
	);

	/** A question the command palette sent to *Ask* (docs/dev/02 §2.28.8). */
	const asked = $derived(data.assistant ? askedIn(page.url.searchParams) : null);
	back.followLayout(phone, () => ({ sheetOpen, asked }));
	function closeSheet() {
		if (editing) return void stopEditing();
		if (page.state.compose) return history.back();
		void goto('/', { replace: true, reset: false });
	}

	// The sheet closes as after a moment; what the field held waits for the next one.
	async function formSaved() {
		if (!sheetOpen) return refreshAll();
		back.left = back.composer?.leaving(true) ?? null;
		await goto('/', { refreshAll: true });
	}

	// Moments kept on this device (docs/dev/02 §2.18.1) show under the capture field as not sent; editable until on their way, and discarding asks twice, as the device holds the only copy.
	async function edit(item: KeptOf<'moment.capture'>) {
		if (!(await outbox.hold(item.command.id))) return;
		const held = outbox.mine.find((i) => i.command.id === item.command.id);
		back.carried(); // a kept moment starts from itself
		void outbox.leaveFor(item, editing);
		editing = held && isKept(held, 'moment.capture') ? held : null;
	}
	async function stopEditing() {
		const item = editing;
		editing = null;
		if (item) await outbox.release(item.command.id);
	}
	onDestroy(() => {
		if (editing) void outbox.leave(editing.command.id);
	});
</script>

<svelte:head><title>{t('home.title')}</title></svelte:head>

{#snippet composer()}
	{#key `${data.draft}:${editing?.command.id ?? ''}:${back.count}`}
		<MomentComposer
			bind:this={back.composer}
			left={back.left}
			onStarted={back.carried}
			candidates={data.people}
			tags={data.entryTags}
			immichLibrary={data.immichLibrary}
			me={{ id: data.user.id, name: data.user.name }}
			today={data.today}
			error={editing ? null : (form?.momentError ?? null)}
			draft={form?.draft ?? data.draft}
			autofocus={data.compose || page.state.compose === true || editing !== null}
			{editing}
			onEditDone={stopEditing}
			onKept={() => sheetOpen && closeSheet()}
			onFormSaved={formSaved}
			homes={data.homes}
			assistant={data.assistant}
			ask={back.ask}
			assistantSeconds={data.assistantSeconds}
			stepped={phone.current}
		/>
	{/key}
{/snippet}

<!-- The rail's column exists only while a date or to-do is close (docs/dev/05 §5.5); one class either way, never a static and a toggled one. -->
<main
	class="mx-auto grid w-full max-w-working gap-x-10 gap-y-6 px-4 {notice.standing
		? 'max-md:pb-6'
		: 'max-md:py-6'} md:px-6 md:py-10 lg:grid-rows-[auto_auto_1fr] {hasRail
		? 'lg:grid-cols-[minmax(0,1fr)_17rem]'
		: 'lg:grid-cols-[minmax(0,1fr)]'}"
>
	<!-- A phone's Home opens on what is ahead, so the heading is for screen readers there. -->
	<header class="max-md:sr-only lg:col-start-1 lg:row-start-1">
		<h1 class="text-2xl font-semibold text-fg">{t('home.heading')}</h1>
		<p class="text-sm text-fg-muted">{t('home.intro')}</p>
	</header>

	<!-- A phone has nothing in this column but the sheet and kept items; empty, it would still cost the grid's gap. -->
	<div
		class="flex min-w-0 flex-col max-lg:order-1 lg:col-start-1 lg:row-start-2 {sheetOpen ||
		form?.momentError ||
		outbox.mine.length ||
		notice.standing
			? ''
			: 'max-md:hidden'}"
	>
		<div class="max-md:hidden">
			{#if !phone.current}{@render composer()}{/if}
		</div>
		{#if sheetOpen || (form?.momentError && phone.current)}
			<div class="md:hidden">
				<ComposeSheet onclose={closeSheet}>{@render composer()}</ComposeSheet>
			</div>
		{/if}

		{#if notice.shown}
			<WhatsNewCard news={notice.news} onclose={notice.close} onclosed={notice.closed} />
		{/if}

		<KeptList people={data.people} onedit={edit} />
	</div>

	<div class="flex min-w-0 flex-col gap-6 max-lg:order-3 lg:col-start-1 lg:row-start-3">
		{#if data.welcome}<WelcomeCard steps={data.welcome} />{/if}
		<DeviceUnlockHint userId={data.user.id} hasPrivateEntry={data.hasPrivateEntry} />
		<LinkSuggestionHint suggestion={data.linkSuggestion} />

		{#if days.length || filtered}
			<StreamFilter
				filter={data.filter}
				members={data.members}
				userId={data.user.id}
				tagChips={data.tagChips}
				tagLine={data.tagLine}
			/>
		{/if}

		{#if days.length}
			<ol class="flex flex-col" data-testid="stream">
				{#each days as day (day.label)}
					<li>
						<div
							class="flex items-center gap-3 pt-4 pb-1.5 text-xs font-semibold tracking-wider text-fg-subtle uppercase"
						>
							{day.label}<span class="h-px flex-1 bg-border"></span>
						</div>
						{#each day.items as item (item.kind === 'run' ? item.id : item.kind + item.id)}
							<!-- A moment's row is the target of *Moment saved · Show* (`saved-moment.ts`). -->
							<article
								id={item.kind === 'moment' ? savedMomentAnchor(item.id) : undefined}
								class="stream-row group relative grid grid-cols-[minmax(32px,auto)_1fr] gap-3 rounded-app px-2.5 py-2.5 transition-colors hover:bg-card"
							>
								{#if item.kind === 'moment'}
									<StreamMoment
										{item}
										members={data.members}
										when={stream.when(item.at)}
										timeZone={data.timeZone}
									/>
								{:else if item.kind === 'run'}
									<StreamRun
										run={item}
										who={who(item)}
										when={stream.when}
										members={data.members}
										open={openRuns.has(item)}
										ontoggle={() => openRuns.toggle(item)}
									/>
								{:else if item.kind === 'person'}
									<StreamPersonAdded
										{item}
										who={who(item)}
										self={item.mine}
										time={stream.when(item.at)}
										members={data.members}
									/>
								{:else if item.kind === 'interaction'}
									<StreamInteraction
										{item}
										who={who(item)}
										self={item.mine}
										time={stream.when(item.at)}
										members={data.members}
									/>
								{:else if item.kind === 'circlePhoto'}
									<StreamCirclePhoto
										{item}
										who={who(item)}
										self={item.mine}
										time={stream.when(item.at)}
									/>
								{:else if item.kind === 'notice'}
									<StreamNotice
										content={item.content}
										who={who(item)}
										self={item.mine}
										time={stream.when(item.at)}
										readerId={data.user.id}
										canOpen={(id) => peopleIds.has(id)}
									/>
								{:else}
									<StreamRelationship
										{item}
										who={who(item)}
										self={item.mine}
										time={stream.when(item.at)}
										members={data.members}
									/>
								{/if}
							</article>
						{/each}
					</li>
				{/each}
			</ol>
			<StreamMore
				href={nextPagesHref(page.url, data.pages)}
				more={data.morePages}
				pages={data.pages}
			/>
		{:else if filtered}
			<EmptyState
				icon="write"
				title={t('home.filter.empty.title')}
				hint={t('home.filter.empty.hint')}
			>
				<Button variant="secondary" href={streamFilterHref(NO_FILTER)}>
					{t('home.filter.clear')}
				</Button>
			</EmptyState>
		{:else if !data.welcome}
			<EmptyState icon="write" title={t('home.empty.title')} hint={t('home.empty.hint')} />
		{/if}
	</div>

	<!-- Absent when empty; from lg the stream takes its column, below lg it stands above the stream (docs/dev/05 §5.5.1). -->
	{#if hasRail}
		<HomeRail
			class="max-lg:order-2"
			{band}
			todos={todoRows}
			today={data.today}
			{justDone}
			{ticksKept}
			todoTickError={form && 'todoTickError' in form ? (form.todoTickError ?? null) : null}
			upcoming={data.upcoming}
			plans={data.plans}
			week={data.week}
			planRowError={form && 'planRowError' in form ? (form.planRowError ?? null) : null}
			planTickError={form && 'planTickError' in form ? (form.planTickError ?? null) : null}
			DateRow={AheadDateRow}
			memories={data.memories}
			{immichMemories}
			{hasMemories}
		/>
	{/if}
</main>
