<script lang="ts">
	import FormError from '#lib/components/ui/FormError.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import Section from '#lib/components/ui/Section.svelte';
	import WhenChip from '#lib/components/when/WhenChip.svelte';
	import { personAhead, personAheadItems } from '#lib/calendar/person-ahead.js';
	import { toneOf, type AheadRow } from '#lib/calendar/this-week.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { contactSectionPath } from '#lib/people/sections.js';
	import { planDayLabel } from '#lib/plans/home-labels.js';
	import { firstName } from '#lib/story/author.js';
	import type { JustDoneTodos } from '#lib/todos/just-done.svelte.js';
	import { keptTicks } from '#lib/todos/kept-ticks.svelte.js';
	import type { CardTodo } from '#lib/todos/todos.js';
	import type { Snippet } from 'svelte';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { removalKey } from '#lib/undo/keys.js';
	import { birthOf } from '#lib/when/resolve.js';
	import NextTodoRow from './NextTodoRow.svelte';
	import type { PersonForm, PersonPageData } from './types';

	// *Next with …*: what is ahead with this person, under the identity card; nothing ahead, no block (docs/dev/design/screens/person.md).
	interface Props {
		data: PersonPageData;
		form: PersonForm;
		rows: CardTodo<PersonPageData['todos'][number]>[];
		justDone: JustDoneTodos<PersonPageData['todos'][number]>;
		/** Home's date row, drawn by the page: `person/` does not import `coming/`. */
		dateRow: Snippet<[AheadRow<{ date: PersonPageData['datesAhead'][number] }>, string, string]>;
	}
	let { data, form, rows, justDone, dateRow }: Props = $props();

	const CAP = 4;
	const i18n = useI18n();
	const t = i18n.t;
	const removals = useRemovals();
	const c = $derived(data.contact);
	const ticksKept = $derived(keptTicks());

	const next = $derived(
		personAhead(
			personAheadItems({
				todos: rows.filter((row) => !removals.isPending(removalKey('todo', row.todo.id))),
				dates: data.datesAhead,
				plans: data.plans.filter((plan) => !removals.isPending(removalKey('plan', plan.id))),
				contactId: c.id,
				birth: birthOf(c),
				today: data.today
			}),
			CAP
		)
	);
</script>

{#if next.rows.length > 0}
	<div data-testid="next-with">
		<Section title={t('contact.next.title', { name: firstName(c.displayName) ?? c.displayName })}>
			<FormError message={form?.todoTickError ?? null} variant="inline" />
			<ul class="flex flex-col">
				{#each next.rows as row (row.key)}
					{@const item = row.item}
					{#if item.kind === 'todo'}
						<NextTodoRow
							todo={item.todo}
							contactId={c.id}
							today={data.today}
							done={item.done}
							{justDone}
							keptTick={ticksKept.get(item.todo.id) ?? null}
						/>
					{:else if item.kind === 'date'}
						<li class="border-t border-border-subtle first:border-t-0">
							<div class="-mx-1.5">
								{@render dateRow(
									{ ...row, item: { date: item.date }, tone: toneOf(row) },
									item.date.label ?? t(`contact.dateKind.${item.date.kind}`),
									contactSectionPath(c.id, 'gifts')
								)}
							</div>
						</li>
					{:else}
						<li class="border-t border-border-subtle first:border-t-0">
							<div class="-mx-1.5">
								<a
									href={contactSectionPath(c.id, 'plans')}
									class="flex min-h-11 items-center gap-2.5 rounded-app px-1.5 py-1.5 hover:bg-bg"
								>
									<span class="min-w-0 flex-1 break-words">
										<span class="block text-sm font-medium text-fg">{item.plan.title}</span>
										{#if row.asks && item.plan.when}
											<WhenChip
												when={item.plan.when}
												state={{ kind: 'passed', on: item.on, approximate: item.approximate }}
												today={data.today}
											/>
										{:else if item.plan.when}
											<span class="block text-xs text-fg-muted">
												{planDayLabel(i18n, item.plan.when, item, data.today)}
											</span>
										{/if}
									</span>
									<span class="shrink-0 text-fg-muted"><Icon name="forward" size={14} /></span>
								</a>
							</div>
						</li>
					{/if}
				{/each}
			</ul>
			{#if next.more > 0}
				<p class="mt-2 text-sm text-fg-muted">{t('contact.next.more', { count: next.more })}</p>
			{/if}
		</Section>
	</div>
{/if}
