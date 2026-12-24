<script lang="ts">
	import { issueCommand } from '#lib/commands/issue.svelte.js';
	import { afterNavigate } from '$app/navigation';
	import KeptItem from '#lib/components/pwa/KeptItem.svelte';
	import FormError from '#lib/components/ui/FormError.svelte';
	import Section from '#lib/components/ui/Section.svelte';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { refocusOpenForm } from './QuickActions.svelte';
	import { cardShape } from '#lib/people/empty-cards.js';
	import { sectionAnchor } from '#lib/people/sections.js';
	import { keepable } from '#lib/pwa/keepable.js';
	import { isKept, type KeptOf } from '#lib/pwa/outbox.js';
	import type { JustDoneTodos } from '#lib/todos/just-done.svelte.js';
	import type { CardTodo } from '#lib/todos/todos.js';
	import { outbox } from '#lib/pwa/outbox.svelte.js';
	import { keptTicks } from '#lib/todos/kept-ticks.svelte.js';
	import { asksForNewTodo } from '#lib/todos/todos.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { removalKey } from '#lib/undo/keys.js';
	import { savedEnhance } from '#lib/undo/saved.js';
	import { tick } from 'svelte';
	import TodoForm from './TodoForm.svelte';
	import TodoRow from './TodoRow.svelte';
	import type { PersonForm, PersonPageData } from './types';

	// The To-dos card (docs/dev/02 §2.26), dated first; under the identity card while one is open, else one line at the end (docs/dev/05 §5.5).
	type Todo = PersonPageData['todos'][number];
	interface Props {
		data: PersonPageData;
		form: PersonForm;
		/** The open to-dos and those just ticked, from the page, which places the card by them. */
		rows: CardTodo<Todo>[];
		justDone: JustDoneTodos<Todo>;
		/** Whether the add form is open; the page holds it, as this card moves. */
		open: boolean;
	}
	let { data, form, rows, justDone, open = $bindable() }: Props = $props();

	const i18n = useI18n();
	const t = i18n.t;
	const removals = useRemovals();
	const c = $derived(data.contact);

	// A to-do on its way out (docs/dev/02 §2.23) is gone from the card while its undo window is open.
	const shown = $derived(
		rows.filter((row) => !removals.isPending(removalKey('todo', row.todo.id)))
	);

	/** To-dos noted here while Stella was out of reach (docs/dev/02 §2.18), until they are sent. */
	const kept = $derived(
		outbox.mine.filter(
			(item): item is KeptOf<'todo.add'> =>
				isKept(item, 'todo.add') && item.command.payload.contactId === c.id
		)
	);
	/** The to-dos ticked here while out of reach: struck through until the tick is sent. */
	const ticksKept = $derived(keptTicks());
	const line = $derived(cardShape('todos', shown.length > 0 || kept.length > 0) === 'line');

	/** Opens the form for a new to-do and brings the reader to it (docs/dev/05 §5.5). */
	export async function add() {
		open = true;
		await tick();
		refocusOpenForm(document.getElementById(sectionAnchor('todos')), 'form[action="?/addTodo"]');
	}
	// The palette's *To-do for …* opens the form (docs/dev/05 §5.4) on a navigation only, so a save's reload does not reopen it.
	afterNavigate(({ to }) => {
		if (to && asksForNewTodo(to.url)) open = true;
	});

	const closeAdding = () => (open = false);
	/** The first to-do moves the card up; the reader is taken along. */
	async function followTheCard() {
		closeAdding();
		await tick();
		document.getElementById(sectionAnchor('todos'))?.scrollIntoView({ block: 'nearest' });
	}

	const text = (formData: FormData, key: string): string | null => {
		const value = String(formData.get(key) ?? '').trim();
		return value.length > 0 ? value : null;
	};

	// Noting a to-do saves through the outbox, keeping it when Stella cannot take it (docs/dev/02 §2.18).
	const keepTodo = $derived(
		keepable(
			{
				toCommand: (formData, id) => {
					const title = text(formData, 'title');
					if (!title) return null;
					return issueCommand({
						id,
						type: 'todo.add',
						payload: {
							contactId: c.id,
							title,
							dueOn: text(formData, 'dueOn'),
							visibility: formData.get('visibility') === 'private' ? 'private' : 'shared'
						}
					});
				},
				about: c.displayName,
				errorKey: 'todoError',
				onApplied: () => {
					removals.notify(t('components.saved'));
					void followTheCard();
				},
				onKept: closeAdding
			},
			savedEnhance(removals, t('components.saved'), closeAdding)
		)
	);

	const rowError = (todoId: string): string | null =>
		form?.todoRowError && form.todoRowError.todoId === todoId ? form.todoRowError.message : null;
</script>

<Section
	id={sectionAnchor('todos')}
	title={t('todos.title')}
	addLabel={t('todos.add')}
	empty={line ? t('todos.none') : undefined}
	error={form?.todoError ?? null}
	bind:open
>
	<FormError message={form?.todoTickError ?? null} variant="inline" />

	{#if kept.length > 0}
		<ul class="mb-3 flex flex-col gap-2" data-testid="kept-todos">
			{#each kept as item (item.command.id)}
				<li>
					<KeptItem {item}>
						<p class="mt-1 text-fg">{item.command.payload.title}</p>
					</KeptItem>
				</li>
			{/each}
		</ul>
	{/if}

	{#if shown.length > 0}
		<ul class="flex flex-col" data-testid="todos">
			{#each shown as { todo, done } (todo.id)}
				<TodoRow
					{todo}
					{done}
					{justDone}
					contactId={c.id}
					today={data.today}
					keptTick={ticksKept.get(todo.id) ?? null}
					error={rowError(todo.id)}
				/>
			{/each}
		</ul>
	{/if}

	{#snippet editor()}
		<TodoForm
			heading={t('todos.form.for', { name: c.displayName })}
			action="?/addTodo"
			submit={keepTodo}
			today={data.today}
			canChooseVisibility
		/>
	{/snippet}
</Section>
