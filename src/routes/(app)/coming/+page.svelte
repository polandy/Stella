<script lang="ts">
	import ComingTabs from '#lib/components/coming/ComingTabs.svelte';
	import { aheadBuckets, type Bucket } from '#lib/calendar/ahead-buckets.js';
	import { homeAheadItems, type HomeAhead } from '#lib/calendar/this-week-items.js';
	import { toneOf, type AheadItem } from '#lib/calendar/this-week.js';
	import AheadDateRow from '#lib/components/coming/AheadDateRow.svelte';
	import ChristmasRow from '#lib/components/stream/ChristmasRow.svelte';
	import ComingUpPlan from '#lib/components/stream/ComingUpPlan.svelte';
	import HouseholdTodoRow from '#lib/components/todos/HouseholdTodoRow.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import FormError from '#lib/components/ui/FormError.svelte';
	import RemoveButton from '#lib/components/ui/RemoveButton.svelte';
	import { occasionLabel } from '#lib/dates/labels.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { JustDoneTodos } from '#lib/todos/just-done.svelte.js';
	import { keptTicks } from '#lib/todos/kept-ticks.svelte.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { removalKey } from '#lib/undo/keys.js';
	import type { ActionData, PageData } from './$types';
	import { refusalOf } from './refusal';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const i18n = useI18n();
	const t = i18n.t;
	const removals = useRemovals();
	const justDone = new JustDoneTodos<PageData['todos'][number]>(removals);
	const rows = $derived(justDone.rows(data.todos));
	const ticksKept = $derived(keptTicks());
	const struck = $derived(new Set(rows.filter((row) => row.done).map((row) => row.todo.id)));

	type Item = HomeAhead<
		PageData['todos'][number],
		PageData['upcoming'][number],
		PageData['plans']['coming'][number],
		NonNullable<PageData['christmas']>
	>;
	const muteId = (date: PageData['upcoming'][number]) =>
		`${date.contactId}/${date.dateId ?? 'birthday'}`;
	const planStays = (row: PageData['plans']['coming'][number]) =>
		!removals.isPending(removalKey('plan', row.plan.id));
	// A just-ticked to-do stays in its place, struck through, while its toast stands.
	const items = $derived<AheadItem<Item>[]>(
		homeAheadItems(
			rows.map((row) => ({ todo: row.todo, done: false })),
			data.upcoming.filter((date) => !removals.isPending(removalKey('date-mute', muteId(date)))),
			data.plans.asking.filter(planStays),
			data.plans.coming.filter(planStays),
			data.christmas,
			data.today
		)
	);
	const sections = $derived(aheadBuckets<Item>(items, data.daysLeftInMonth));
	const count = $derived(
		items.filter((i) => !(i.item.kind === 'todo' && struck.has(i.item.todo.id))).length
	);
	const failed = $derived(refusalOf(form));

	/** The rule between rows, the one `HouseholdTodoRow` draws itself. */
	const DIVIDED = 'border-t border-border-subtle first:border-t-0';

	const HEADING = {
		overdue: 'coming.bucket.overdue',
		today: 'coming.bucket.today',
		week: 'coming.bucket.week',
		month: 'coming.bucket.month',
		later: 'coming.bucket.later',
		noDay: 'coming.bucket.noDay'
	} as const satisfies Record<Bucket, string>;
</script>

<svelte:head><title>{t('coming.pageTitle')}</title></svelte:head>

<main class="mx-auto flex w-full max-w-reading flex-col gap-4 px-4 py-6 md:px-6 md:py-10">
	<ComingTabs chosen="all" />

	<div
		id="coming-view-panel"
		role="tabpanel"
		aria-labelledby="coming-view-all"
		class="flex flex-col gap-4"
	>
		<h1 class="flex items-baseline gap-2 text-2xl font-semibold text-fg">
			{t('coming.title')}
			{#if count > 0}
				<span class="text-sm font-normal text-fg-muted" data-testid="coming-count">{count}</span>
			{/if}
		</h1>

		<FormError message={failed} />

		{#each sections as section (section.bucket)}
			<section
				class="rounded-app bg-card px-4 py-3 shadow-card"
				aria-labelledby="coming-{section.bucket}"
				data-testid="coming-{section.bucket}"
			>
				<h2
					id="coming-{section.bucket}"
					class="flex items-baseline gap-2 text-xs font-semibold tracking-wider uppercase {section.bucket ===
					'overdue'
						? 'text-danger'
						: 'text-fg'}"
				>
					{t(HEADING[section.bucket])}
					<span class="font-normal text-fg-muted">{section.items.length}</span>
				</h2>
				<ul class="mt-1">
					{#each section.items as row (row.key)}
						{@const item = row.item}
						{#if item.kind === 'todo'}
							<HouseholdTodoRow
								todo={item.todo}
								variant="list"
								today={data.today}
								done={struck.has(item.todo.id)}
								{justDone}
								keptTick={ticksKept.get(item.todo.id) ?? null}
							/>
						{:else if item.kind === 'date'}
							{@const date = item.date}
							<li class="flex min-h-11 items-center gap-2 {DIVIDED}">
								<div class="-ml-1.5 min-w-0 flex-1">
									<AheadDateRow row={{ ...row, item, tone: toneOf(row) }} />
								</div>
								<RemoveButton
									kind="date-mute"
									id={muteId(date)}
									action="?/muteDate"
									fields={{ contactId: date.contactId, dateId: date.dateId ?? '' }}
									label={t('home.muteDateFor', {
										name: date.contactName,
										occasion: occasionLabel(i18n, date)
									})}
									removed={t('home.dateMuted', { name: date.contactName })}
									inline={t('home.muteDate')}
									class="shrink-0 text-xs"
								/>
							</li>
						{:else if item.kind === 'occasion'}
							<li class={DIVIDED}>
								<div class="-mx-1.5">
									<ChristmasRow christmas={item.christmas} tone={toneOf(row)} />
								</div>
							</li>
						{:else}
							<li
								class="grid min-h-11 grid-cols-[28px_minmax(0,1fr)] gap-2.5 py-2.5 {DIVIDED} {row.asks
									? 'items-start'
									: 'items-center'}"
							>
								<ComingUpPlan
									row={item.plan}
									asks={row.asks === true}
									today={data.today}
									error={null}
								/>
							</li>
						{/if}
					{/each}
				</ul>
			</section>
		{:else}
			<EmptyState icon="calendar" title={t('coming.empty')} hint={t('coming.emptyHint')}>
				<div class="flex flex-wrap justify-center gap-2">
					<Button variant="secondary" href="/contacts">{t('coming.addTodo')}</Button>
					<Button variant="secondary" href="/gifts">{t('coming.noteIdea')}</Button>
				</div>
			</EmptyState>
		{/each}
	</div>
</main>
