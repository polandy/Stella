<script lang="ts">
	import type { Component } from 'svelte';
	import HouseholdTodoRow from '#lib/components/todos/HouseholdTodoRow.svelte';
	import FormError from '#lib/components/ui/FormError.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import { thisWeek, type AheadRow } from '#lib/calendar/this-week.js';
	import { homeAheadItems, type HomeAhead } from '#lib/calendar/this-week-items.js';
	import { occasionLabel, whenLabel } from '#lib/dates/labels.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import type { KeptOf } from '#lib/pwa/outbox.js';
	import type { HouseholdTodoView } from '#lib/todos/household.js';
	import type { JustDoneTodos } from '#lib/todos/just-done.svelte.js';
	import type { CardTodo } from '#lib/todos/todos.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { removalKey } from '#lib/undo/keys.js';
	import type { PageData } from '../../../routes/(app)/$types';
	import ChristmasRow from './ChristmasRow.svelte';
	import ComingUpPlan from './ComingUpPlan.svelte';

	// Home's one list by urgency (docs/dev/design/screens/home.md).
	interface Props {
		todos: readonly CardTodo<HouseholdTodoView>[];
		today: string;
		justDone: JustDoneTodos<HouseholdTodoView>;
		ticksKept: Map<string, KeptOf<'todo.tick'>>;
		week: PageData['week'];
		asking: PageData['plans']['asking'];
		planRowError: { planId: string | null; message: string } | null;
		/** Draws a date; handed in, as `stream/` takes no import from `coming/`. */
		DateRow: Component<{ row: AheadRow<{ date: PageData['upcoming'][number] }> }>;
		/** A refused tick or *Done*, said here while the fold that also says it is closed. */
		errors: readonly (string | null)[];
		/** Whether *Everything ahead* is open. */
		open: boolean;
		foldId: string;
	}
	let {
		todos,
		today,
		justDone,
		ticksKept,
		week: ahead,
		asking,
		planRowError,
		DateRow,
		errors,
		open = $bindable(),
		foldId
	}: Props = $props();

	const i18n = useI18n();
	const t = i18n.t;
	const removals = useRemovals();
	const uid = $props.id();

	// Both caps are drawn and CSS picks one, so the server's page is already right on a phone.
	const CAP_PHONE = 4;
	const CAP_WIDE = 6;

	type Item = HomeAhead<
		HouseholdTodoView,
		PageData['upcoming'][number],
		PageData['week']['outings'][number],
		NonNullable<PageData['week']['christmas']>
	>;
	const week = $derived(
		thisWeek<Item>(
			homeAheadItems(
				todos,
				ahead.dates.filter(
					(date) =>
						!removals.isPending(
							removalKey('date-mute', `${date.contactId}/${date.dateId ?? 'birthday'}`)
						)
				),
				asking.filter((row) => !removals.isPending(removalKey('plan', row.plan.id))),
				ahead.outings.filter((row) => !removals.isPending(removalKey('plan', row.plan.id))),
				ahead.christmas,
				today
			),
			CAP_WIDE
		)
	);

	// `today` is already the household's day, so it is formatted as written.
	const dateLine = $derived(
		new Intl.DateTimeFormat(i18n.intlLocale, {
			weekday: 'long',
			day: 'numeric',
			month: 'long',
			timeZone: 'UTC'
		}).format(new Date(today))
	);

	function nextLine(row: AheadRow<Item>): string {
		const { item } = row;
		if (item.kind === 'date') {
			const what = `${item.date.contactName} ${occasionLabel(i18n, item.date)}`;
			return t('home.nextUp', { what, when: whenLabel(i18n, row.days!, item.date.date) });
		}
		if (item.kind === 'todo') {
			const when = whenLabel(i18n, row.days!, item.todo.dueOn!);
			return t('home.nextUp', { what: item.todo.title, when });
		}
		if (item.kind === 'occasion') {
			const what = whenLabel(i18n, row.days!, item.christmas.date);
			return t('home.christmas', { when: what });
		}
		const when = whenLabel(i18n, row.days!, item.plan.on);
		return t('home.nextUp', { what: item.plan.plan.title, when });
	}
</script>

<p class="text-sm text-fg-muted">{dateLine}</p>

<section
	aria-labelledby="{uid}-title"
	data-testid="this-week"
	class="rounded-app bg-card px-3.5 py-2 max-lg:border max-lg:border-border lg:px-3"
>
	<div class="flex items-center justify-between gap-2">
		<h2 id="{uid}-title" class="text-sm font-semibold text-fg">
			{t('home.thisWeek')}
			{#if week.due > 0}<span class="font-normal text-fg-muted">{week.due}</span>{/if}
		</h2>
		<button
			type="button"
			class="min-h-11 rounded-app text-xs font-medium text-link hover:underline"
			aria-expanded={open}
			aria-controls={foldId}
			onclick={() => (open = !open)}
		>
			{t('home.everythingAhead')}
		</button>
	</div>
	<ul class="flex flex-col">
		{#each week.rows as row, i (row.key)}
			{@const item = row.item}
			{@const folded = i >= CAP_PHONE ? 'max-lg:hidden' : ''}
			{#if item.kind === 'todo'}
				<HouseholdTodoRow
					todo={item.todo}
					variant="band"
					{today}
					done={false}
					{justDone}
					keptTick={ticksKept.get(item.todo.id) ?? null}
					overdue={row.tone === 'bad'}
					idPrefix="week-"
					class={folded}
				/>
			{:else if item.kind === 'date'}
				<li class={folded}><DateRow row={{ ...row, item }} /></li>
			{:else if item.kind === 'occasion'}
				<li class={folded}><ChristmasRow christmas={item.christmas} tone={row.tone} /></li>
			{:else}
				<li
					class="grid min-h-11 grid-cols-[28px_minmax(0,1fr)] gap-2.5 px-1.5 py-1.5 {row.asks
						? 'items-start'
						: 'items-center'} {folded}"
				>
					<ComingUpPlan
						row={item.plan}
						asks={row.asks === true}
						{today}
						error={planRowError?.planId === item.plan.plan.id ? planRowError.message : null}
					/>
				</li>
			{/if}
		{:else}
			<li class="flex min-h-11 items-center gap-2.5 px-1.5 py-1.5">
				<span class="shrink-0 text-success"><Icon name="done" size={16} /></span>
				<span class="min-w-0 break-words">
					<span class="block text-sm font-medium text-fg">{t('home.nothingDue')}</span>
					{#if week.next}
						<span class="block text-xs text-fg-muted">{nextLine(week.next)}</span>
					{/if}
				</span>
			</li>
		{/each}
	</ul>
	{#if week.due > CAP_PHONE}
		<button
			type="button"
			class="min-h-11 rounded-app px-1.5 text-xs font-medium text-link hover:underline {week.due >
			CAP_WIDE
				? ''
				: 'lg:hidden'}"
			onclick={() => (open = true)}
		>
			{t('home.showAll', { count: week.due })}
		</button>
	{/if}
	{#if !open}
		{#each errors as message, i (i)}
			<FormError {message} variant="inline" size="xs" />
		{/each}
	{/if}
</section>
