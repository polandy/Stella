<script lang="ts">
	import Icon from '#lib/components/ui/Icon.svelte';
	import type { IconName } from '#lib/components/ui/icons.js';
	import {
		allTicked,
		datedAs,
		edited,
		momentToggled,
		rowsOf,
		settledAs,
		toggled,
		withoutGiver,
		type Review,
		type ReviewRow
	} from '#lib/assistant/review.js';
	import { notYetLines, type ItemKind } from '#lib/assistant/proposals.js';
	import { dayLabel } from '#lib/dates/labels.js';
	import { occasionLabel } from '#lib/gifts/labels.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import type { ComposerCandidate } from '#lib/stream/composer-state.js';
	import { monthLabel } from '#lib/when/labels.js';
	import ProposalDay from './ProposalDay.svelte';
	import ProposalPerson from './ProposalPerson.svelte';

	// *Sort it out*'s proposals (docs/dev/02 §2.28.1): the moment first, ticked unless the text only states person facts; every change is a new review; Save files what is ticked.

	interface Props {
		review: Review;
		/** The field says something else than what was sorted. */
		stale: boolean;
		/** Photos are attached, so the moment is saved whatever its tick says. */
		momentHeld: boolean;
		candidates: readonly ComposerCandidate[];
		onchange: (review: Review) => void;
		onresort: () => void;
	}
	let { review, stale, momentHeld, candidates, onchange, onresort }: Props = $props();

	const i18n = useI18n();
	const t = i18n.t;
	const rows = $derived(rowsOf(review));
	const notYet = $derived(notYetLines(review.sorted));
	const momentTicked = $derived(review.momentTicked || momentHeld);
	const everyTicked = $derived(momentTicked && rows.every((row) => row.ticked));

	const ICON: Record<ItemKind, IconName> = {
		note: 'note',
		gift: 'gift',
		todo: 'todo',
		date: 'calendar',
		plan: 'explore',
		birthday: 'birthday',
		school: 'school'
	};
	const KIND = {
		note: 'assistant.kind.note',
		gift: 'assistant.kind.gift',
		todo: 'assistant.kind.todo',
		date: 'assistant.kind.date',
		plan: 'assistant.kind.plan',
		birthday: 'assistant.kind.birthday',
		school: 'assistant.kind.school'
	} as const;
	const DATE_KIND = {
		birthday: 'contact.dateKind.birthday',
		anniversary: 'contact.dateKind.anniversary',
		custom: 'contact.dateKind.custom'
	} as const;

	const kindOf = (row: ReviewRow) =>
		row.kind === 'gift' && row.given ? 'assistant.kind.giftGiven' : KIND[row.kind];

	const YEAR = /^\d{4}$/;
	const DAY = /^(?:\d{4}|-)-\d{2}-\d{2}$/;

	/** A birthday or a birth year as the person page says it; any other fact as it is. */
	const factLabel = (value: string) =>
		YEAR.test(value)
			? t('assistant.bornIn', { year: value })
			: DAY.test(value)
				? dayLabel(i18n, value)
				: value;

	/** What a birthday row proposes: the day, else the year the age gives. */
	const birthdayOf = (row: ReviewRow) =>
		row.day ? dayLabel(i18n, row.day) : t('assistant.bornIn', { year: row.birthYear ?? '' });

	/** The day or month beside a row's text, in the member's words; a given gift's day stands below it (`ProposalDay`). */
	function whenOf(row: ReviewRow): string | null {
		if (row.kind === 'birthday') return null;
		if (row.kind === 'gift')
			return row.given && row.occasion ? occasionLabel(t, row.occasion) : null;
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
			<label class="tap-target flex cursor-pointer items-center">
				<input
					type="checkbox"
					checked={momentTicked}
					disabled={stale || momentHeld}
					onchange={() => onchange(momentToggled(review))}
					aria-label={t('assistant.keepMoment')}
					class="mt-1 size-5 shrink-0"
					data-testid="proposal-moment"
				/>
			</label>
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
					{#if row.kind === 'birthday'}
						<p class="min-w-0 flex-1 text-sm text-fg">{birthdayOf(row)}</p>
					{:else}
						<input
							value={row.text}
							oninput={(event) => onchange(edited(review, row.key, event.currentTarget.value))}
							aria-label={t('assistant.rowText')}
							disabled={stale}
							class="min-w-0 grow basis-52 rounded bg-transparent text-sm text-fg outline-none focus:ring-2 focus:ring-primary/40"
						/>
					{/if}
					<ProposalPerson
						person={row.person}
						names={review.sorted.names}
						context={review.sorted.context}
						{candidates}
						onsettle={(id) => onchange(settledAs(review, row.personKey, id))}
					/>
					{#if row.giver && row.giverKey !== null}
						{@const key = row.giverKey}
						<ProposalPerson
							person={row.giver}
							given={row.given}
							names={review.sorted.names}
							context={review.sorted.context}
							{candidates}
							onsettle={(id) => onchange(settledAs(review, key, id))}
							onnone={() => onchange(withoutGiver(review, key))}
							exclude={row.person.status === 'known' ? row.person.id : undefined}
						/>
					{/if}
					{#if row.person.status === 'open' || row.giver?.status === 'open'}
						<p class="basis-full text-xs text-fg-muted">{t('assistant.pickFirst')}</p>
					{/if}
					{#if row.nothingNew}
						<p class="basis-full text-xs text-fg-muted">{t('assistant.onRecord')}</p>
					{/if}
					{#if row.dated && row.day}
						<ProposalDay
							day={row.day}
							years={row.dated.years}
							today={row.dated.today}
							disabled={stale}
							onpick={(day) => onchange(datedAs(review, row.key, day))}
						/>
					{/if}
					{#if row.previous}
						<p class="basis-full text-xs text-fg-muted" data-testid="proposal-previous">
							{t('assistant.replaces', { previous: factLabel(row.previous) })}
						</p>
					{/if}
				</div>
				<label class="tap-target flex cursor-pointer items-center gap-2">
					<input
						type="checkbox"
						checked={row.ticked && row.savable}
						disabled={!row.savable || stale}
						onchange={() => onchange(toggled(review, row.key))}
						aria-label={t('assistant.keep', {
							text: row.kind === 'birthday' ? birthdayOf(row) : row.text
						})}
						class="mt-1 size-5 shrink-0"
					/>
				</label>
			</li>
		{/each}
	</ul>

	{#each notYet as line, index (index)}
		{@const what = t(`assistant.notYet.${line.action}`, line)}
		<p class="px-1 text-sm break-words text-fg-muted" data-testid="proposal-not-yet">
			{t('assistant.notYet')}
			{#if line.personId}
				<a href="/contacts/{line.personId}" class="text-link hover:underline">{what}</a>
			{:else}
				{what}
			{/if}
		</p>
	{/each}
	{#if rows.length === 0 && notYet.length === 0}
		<p class="px-1 text-sm text-fg-muted">{t('assistant.nothing')}</p>
	{/if}
	{#if review.sorted.unread > 0}
		<p class="px-1 text-xs text-fg-muted">
			{t('assistant.unread', { count: review.sorted.unread })}
		</p>
	{/if}
</section>
