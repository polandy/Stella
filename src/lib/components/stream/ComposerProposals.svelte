<script lang="ts">
	import Icon from '#lib/components/ui/Icon.svelte';
	import type { IconName } from '#lib/components/ui/icons.js';
	import type { ItemKind } from '#lib/assistant/answer.js';
	import {
		allTicked,
		edited,
		rowsOf,
		settledAs,
		toggled,
		type Review,
		type ReviewRow
	} from '#lib/assistant/review.js';
	import { dayLabel } from '#lib/dates/labels.js';
	import { occasionLabel } from '#lib/gifts/labels.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import type { ComposerCandidate } from '#lib/stream/composer-state.js';
	import { monthLabel } from '#lib/when/labels.js';
	import ProposalPerson from './ProposalPerson.svelte';

	// *Sort it out*'s proposals (docs/dev/02 §2.28.1): the moment always saved first; every change is a new review; Save files what is ticked.

	interface Props {
		review: Review;
		/** The field says something else than what was sorted. */
		stale: boolean;
		candidates: readonly ComposerCandidate[];
		onchange: (review: Review) => void;
		onresort: () => void;
	}
	let { review, stale, candidates, onchange, onresort }: Props = $props();

	const i18n = useI18n();
	const t = i18n.t;
	const rows = $derived(rowsOf(review));
	const everyTicked = $derived(rows.every((row) => row.ticked));

	const ICON: Record<ItemKind, IconName> = {
		note: 'note',
		gift: 'gift',
		todo: 'todo',
		date: 'calendar',
		plan: 'explore'
	};
	const KIND = {
		note: 'assistant.kind.note',
		gift: 'assistant.kind.gift',
		todo: 'assistant.kind.todo',
		date: 'assistant.kind.date',
		plan: 'assistant.kind.plan'
	} as const;
	const DATE_KIND = {
		birthday: 'contact.dateKind.birthday',
		anniversary: 'contact.dateKind.anniversary',
		custom: 'contact.dateKind.custom'
	} as const;

	const kindOf = (row: ReviewRow) =>
		row.kind === 'gift' && row.given ? 'assistant.kind.giftGiven' : KIND[row.kind];

	/** The day or month beside a row's text, in the member's words. */
	function whenOf(row: ReviewRow): string | null {
		if (row.kind === 'gift' && row.given && row.day) {
			const given = t('gifts.state.given', { day: dayLabel(i18n, row.day) });
			return row.occasion ? `${given} · ${occasionLabel(t, row.occasion)}` : given;
		}
		if (row.kind === 'date' && row.day)
			return `${t(DATE_KIND[row.dateKind ?? 'custom'])} · ${dayLabel(i18n, row.day)}`;
		if (row.kind === 'todo' && row.day) return t('assistant.due', { day: dayLabel(i18n, row.day) });
		if (row.day) return dayLabel(i18n, row.day);
		if (row.month) return monthLabel(i18n, row.month);
		return null;
	}
</script>

<section
	class="mx-3 mb-2 flex flex-col gap-1 rounded-app border border-border-subtle bg-bg p-2"
	aria-label={t('assistant.suggestions')}
	data-testid="composer-proposals"
>
	<div class="flex items-center gap-2 px-1 text-xs font-semibold text-fg-muted">
		<Icon name="sparkle" size={14} />
		<span>{t('assistant.suggestions')}</span>
		{#if rows.length > 0 && !everyTicked}
			<button
				type="button"
				onclick={() => onchange(allTicked(review))}
				class="ml-auto text-link hover:underline"
			>
				{t('assistant.tickAll')}
			</button>
		{/if}
	</div>

	{#if stale}
		<p
			class="flex flex-wrap items-center gap-2 rounded-app bg-warning-soft px-2 py-1 text-sm text-fg"
			role="status"
		>
			{t('assistant.stale')} ·
			<button type="button" onclick={onresort} class="font-semibold text-link hover:underline">
				{t('assistant.sortAgain')}
			</button>
		</p>
	{/if}

	<ul class="flex flex-col divide-y divide-border-subtle {stale ? 'opacity-60' : ''}">
		<li class="flex items-start gap-2 px-1 py-2">
			<Icon name="journal" size={16} class="mt-0.5 shrink-0 text-fg-muted" />
			<div class="min-w-0 flex-1">
				<p class="text-xs text-fg-muted">{t('assistant.kind.moment')}</p>
				<p class="line-clamp-2 font-serif text-sm text-fg">{review.text}</p>
			</div>
			<input
				type="checkbox"
				checked
				disabled
				aria-label={t('assistant.momentAlways')}
				class="mt-1 size-5 shrink-0"
			/>
		</li>
		{#each rows as row (row.key)}
			<li
				class="flex flex-wrap items-start gap-2 px-1 py-2"
				data-proposal={row.kind}
				data-given={row.given || undefined}
			>
				<Icon name={ICON[row.kind]} size={16} class="mt-0.5 shrink-0 text-fg-muted" />
				<div class="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
					<p class="basis-full text-xs text-fg-muted">
						{t(kindOf(row))}{#if whenOf(row)}&nbsp;· {whenOf(row)}{/if}
					</p>
					<input
						value={row.text}
						oninput={(event) => onchange(edited(review, row.key, event.currentTarget.value))}
						aria-label={t('assistant.rowText')}
						disabled={stale}
						class="min-w-0 flex-1 rounded bg-transparent text-sm text-fg outline-none focus:ring-2 focus:ring-primary/40"
					/>
					<ProposalPerson
						person={row.person}
						names={review.sorted.names}
						{candidates}
						onsettle={(said, id) => onchange(settledAs(review, said, id))}
					/>
				</div>
				<label class="tap-target flex cursor-pointer items-center gap-2">
					{#if row.person.status === 'open'}
						<span class="text-xs text-fg-muted">{t('assistant.pickFirst')}</span>
					{/if}
					<input
						type="checkbox"
						checked={row.ticked && row.savable}
						disabled={!row.savable || stale}
						onchange={() => onchange(toggled(review, row.key))}
						aria-label={t('assistant.keep', { text: row.text })}
						class="mt-1 size-5 shrink-0"
					/>
				</label>
			</li>
		{/each}
	</ul>

	{#if rows.length === 0}
		<p class="px-1 text-sm text-fg-muted">{t('assistant.nothing')}</p>
	{/if}
	{#if review.sorted.unread > 0}
		<p class="px-1 text-xs text-fg-muted">
			{t('assistant.unread', { count: review.sorted.unread })}
		</p>
	{/if}
</section>
