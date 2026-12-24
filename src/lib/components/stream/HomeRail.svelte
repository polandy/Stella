<script lang="ts">
	import { anyAhead } from '#lib/calendar/this-week-items.js';
	import { occasionTone } from '#lib/calendar/this-week.js';
	import ChristmasRow from '#lib/components/stream/ChristmasRow.svelte';
	import ComingUp from '#lib/components/stream/ComingUp.svelte';
	import RailSection from '#lib/components/stream/RailSection.svelte';
	import ThisWeek from '#lib/components/stream/ThisWeek.svelte';
	import MemoryBand from '#lib/components/memories/MemoryBand.svelte';
	import type { ImmichMemories } from '#lib/components/memories/immich-memories.svelte.js';
	import TodoBand from '#lib/components/todos/TodoBand.svelte';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import type { KeptOf } from '#lib/pwa/outbox.js';
	import { memoryRail, railSummary } from '#lib/stream/rail-summary.js';
	import type { HouseholdTodoView, TodoBand as Band } from '#lib/todos/household.js';
	import type { JustDoneTodos } from '#lib/todos/just-done.svelte.js';
	import type { CardTodo } from '#lib/todos/todos.js';
	import type { ComponentProps } from 'svelte';
	import type { PageData } from '../../../routes/(app)/$types';

	// Home's rail (docs/dev/05 §5.5); Home mounts it only while a section has something, and places it.
	interface Props {
		band: Band<HouseholdTodoView>;
		/** Every open to-do and those just ticked. */
		todos: readonly CardTodo<HouseholdTodoView>[];
		today: string;
		justDone: JustDoneTodos<HouseholdTodoView>;
		ticksKept: Map<string, KeptOf<'todo.tick'>>;
		todoTickError: string | null;
		upcoming: PageData['upcoming'];
		plans: PageData['plans'];
		week: PageData['week'];
		planRowError: { planId: string | null; message: string } | null;
		planTickError: string | null;
		DateRow: ComponentProps<typeof ThisWeek>['DateRow'];
		memories: PageData['memories'];
		immichMemories: ImmichMemories;
		hasMemories: boolean;
		class: string;
	}
	let {
		band,
		todos,
		today,
		justDone,
		ticksKept,
		todoTickError,
		upcoming,
		plans,
		week,
		planRowError,
		planTickError,
		DateRow,
		memories,
		immichMemories,
		hasMemories,
		class: className
	}: Props = $props();

	const t = useTranslate();

	const uid = $props.id();
	let everything = $state(false);
	const hasAhead = $derived(anyAhead(week, plans.asking, todos));
	const hasComingUp = $derived(
		upcoming.length > 0 || plans.asking.length > 0 || plans.coming.length > 0
	);
	// With only later to-dos the band's *Show all* is what the fold has to show.
	const hasBand = $derived(band.rows.length > 0 || (!hasComingUp && band.open > 0));
	// A phone folds *On this day* to one line: how many, and the first (docs/dev/05 §5.5.1).
	const memorySummary = $derived.by(() => {
		const { count, first } = memoryRail(
			memories.years,
			memories.photos.length + immichMemories.years.reduce((sum, year) => sum + year.total, 0)
		);
		return railSummary(count, first);
	});
</script>

<aside
	class="flex min-w-0 flex-col gap-6 max-lg:gap-3 lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:self-start {className}"
	aria-label={t('home.atAGlance')}
>
	{#if hasAhead}
		<div class="flex flex-col gap-2">
			<ThisWeek
				{todos}
				{today}
				{justDone}
				{ticksKept}
				{week}
				asking={plans.asking}
				{planRowError}
				{DateRow}
				errors={[todoTickError, planTickError]}
				bind:open={everything}
				foldId="{uid}-everything"
			/>
		</div>
	{/if}
	{#if hasAhead || hasMemories}
		<!-- Without a box of its own while empty, so *Everything ahead* always has its target. -->
		<div
			class={everything || hasMemories
				? 'flex flex-col gap-6 max-lg:gap-0 max-lg:divide-y max-lg:divide-border max-lg:rounded-app max-lg:border max-lg:border-border max-lg:bg-card'
				: 'contents'}
		>
			<div id="{uid}-everything" class="contents">
				{#if everything}
					{#if hasBand}
						<RailSection icon="todo" title={t('todos.band.title')} alwaysOpen testid="todo-band">
							<TodoBand {band} {today} {justDone} {ticksKept} error={todoTickError} />
						</RailSection>
					{/if}
					{#if week.christmas}
						<div class="max-lg:px-3.5 max-lg:py-1.5" data-testid="ahead-christmas">
							<ChristmasRow
								christmas={week.christmas}
								tone={occasionTone(week.christmas)}
								class="lg:hover:bg-card"
							/>
						</div>
					{/if}
					{#if hasComingUp}
						<ComingUp {upcoming} {plans} {today} {planRowError} {planTickError} />
					{/if}
				{/if}
			</div>
			{#if hasMemories}
				<RailSection
					icon="memories"
					title={t('memories.title')}
					summary={memorySummary}
					testid="memory-band"
				>
					<MemoryBand
						years={memories.years}
						photos={memories.photos}
						more={memories.more}
						{today}
						immich={immichMemories}
					/>
				</RailSection>
			{/if}
		</div>
	{/if}
</aside>
