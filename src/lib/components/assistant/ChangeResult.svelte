<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import type { SetLine, SetResult } from '#lib/stream/composer-send.js';

	// What a change set saved, with one undo for all of it (docs/dev/02 §2.28.1).

	interface Props {
		result: SetResult;
		/** A save is under way. */
		busy: boolean;
		onundo: () => void;
		ondismiss: () => void;
		onedit: () => void;
	}
	let { result, busy, onundo, ondismiss, onedit }: Props = $props();

	const t = useTranslate();
	// The moment's line counts only once it is saved or kept.
	const lines = $derived(
		result.lines.filter((line) => line.action !== 'moment' || result.moment?.state !== 'pending')
	);

	const KINDS = {
		moment: 'assistant.kind.moment',
		'note.add': 'assistant.kind.note',
		'gift.idea': 'assistant.kind.gift',
		'gift.given': 'assistant.kind.giftGiven',
		'todo.add': 'assistant.kind.todo',
		'date.add': 'assistant.kind.date',
		'plan.add': 'assistant.kind.plan',
		'birthday.set': 'assistant.kind.birthday',
		'school.set': 'assistant.kind.school'
	} as const;
	const CHANGES = {
		'birthday.set': 'assistant.kind.birthdayChange',
		'school.set': 'assistant.kind.schoolChange'
	} as const;
	const kindOf = ({ action, changes }: SetLine) =>
		changes && (action === 'birthday.set' || action === 'school.set')
			? CHANGES[action]
			: KINDS[action];
</script>

<section class="mx-3 mb-2 rounded-app bg-bg p-3" role="status" data-testid="change-result">
	{#if result.status === 'undone'}
		<h2 class="text-sm font-bold text-fg">{t('assistant.undone')}</h2>
		<p class="text-xs text-fg-muted">{t('assistant.undoneText')}</p>
		{#if result.momentLeft}
			<p class="mt-2 text-sm text-fg">
				{t(
					result.momentLeft.why === 'changed'
						? 'assistant.momentStays'
						: 'assistant.momentNotRemoved'
				)}
				<a
					class="tap-target font-semibold text-link"
					href="/contacts/{result.momentLeft.contactId}/journal"
				>
					{t('assistant.openJournal')}
				</a>
			</p>
		{/if}
		{#if result.kept.length > 0}
			<p class="mt-2 text-sm text-fg">{t('assistant.undoKept')}</p>
			<ul class="text-sm break-words text-fg-muted">
				{#each result.kept as item, index (index)}
					<li>{item.name ? `${item.name}: ` : ''}{item.title}</li>
				{/each}
			</ul>
		{/if}
		<div class="mt-2 flex flex-wrap gap-2">
			<Button type="button" variant="secondary" size="sm" onclick={onedit}>
				{t('assistant.editAgain')}
			</Button>
		</div>
	{:else}
		<h2 class="text-sm font-bold text-fg">{t('assistant.filed', { count: lines.length })}</h2>
		<ul class="mt-2 flex flex-col gap-1">
			{#each lines as line, index (index)}
				<li class="flex gap-2 text-sm text-fg">
					<Icon name="done" size={14} class="mt-1 shrink-0" />
					<span class="min-w-0 break-words">
						{t(kindOf(line))}{#if line.name}: <b>{line.name}</b>{/if}{#if line.value}, {line.value}{/if}
					</span>
				</li>
			{/each}
		</ul>
		{#if result.moment?.state === 'pending' && !busy}
			<p class="mt-2 text-sm text-fg-muted">{t('assistant.momentPending')}</p>
		{/if}
		{#if result.error !== null}
			<p class="mt-2 text-sm text-danger" role="alert">
				{result.error || t('assistant.undoFailed')}
			</p>
		{/if}
		<div class="mt-3 flex flex-wrap gap-2">
			<Button
				type="button"
				variant="secondary"
				size="sm"
				disabled={busy || result.status === 'undoing'}
				onclick={onundo}
			>
				{t('assistant.undoAll')}
			</Button>
			<Button
				type="button"
				variant="ghost"
				size="sm"
				disabled={result.status === 'undoing'}
				onclick={ondismiss}
			>
				{t('assistant.writeMore')}
			</Button>
		</div>
	{/if}
</section>
