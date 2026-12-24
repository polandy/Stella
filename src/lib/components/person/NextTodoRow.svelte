<script lang="ts">
	import TodoTick from '#lib/components/todos/TodoTick.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import type { KeptOf } from '#lib/pwa/outbox.js';
	import type { JustDoneTodos } from '#lib/todos/just-done.svelte.js';
	import { dueLabel, dueStanding } from '#lib/todos/todos.js';
	import type { PersonPageData } from './types';

	// A to-do in *Next with …*: ticked as on its card, everything else stays there.
	interface Props {
		todo: PersonPageData['todos'][number];
		contactId: string;
		today: string;
		done: boolean;
		justDone: JustDoneTodos<PersonPageData['todos'][number]>;
		keptTick: KeptOf<'todo.tick'> | null;
	}
	let { todo, contactId, today, done, justDone, keptTick }: Props = $props();

	const i18n = useI18n();
	const t = i18n.t;
	let ticking = $state(false);
	const ticked = $derived(ticking || done || keptTick !== null);
	// The card below holds the same to-do, so the ids must differ.
	const checkboxId = $derived(`next-todo-tick-${todo.id}`);
	const overdue = $derived(dueStanding(todo.dueOn, today) === 'overdue');
</script>

<li class="flex min-h-11 items-start gap-3 border-t border-border-subtle py-1.5 first:border-t-0">
	<div class="min-w-0 flex-1">
		<label
			for={checkboxId}
			class="block text-sm font-medium break-words {ticked
				? 'text-fg-muted line-through'
				: 'cursor-pointer text-fg'}"
		>
			{todo.title}
		</label>
		<p class="text-xs {overdue ? 'text-danger' : 'text-fg-muted'}" data-testid="next-todo-due">
			{#if keptTick}
				<span class="inline-flex items-center gap-1">
					<Icon name="offline" size={11} />{t('home.outbox.notSent')}
				</span>
			{:else}
				{dueLabel(i18n, todo.dueOn, today)}
			{/if}
		</p>
	</div>
	<TodoTick {todo} {contactId} {done} {justDone} {keptTick} id={checkboxId} bind:ticking />
</li>
