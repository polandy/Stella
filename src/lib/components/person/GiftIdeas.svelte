<script lang="ts">
	import Icon from '#lib/components/ui/Icon.svelte';
	import type { Snippet } from 'svelte';
	import type { PartialDate } from '#lib/dates/partial-date.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { occasionHeading } from '#lib/gifts/labels.js';
	import { byOccasion, occasionTally } from '#lib/gifts/occasions.js';
	import GiftRow from './GiftRow.svelte';
	import type { GiverChoices, GroupLink, PersonPageData } from './types';

	// The *Ideas* tab: open ideas, *Later* (docs/dev/02 §2.25.8), *Ready to give* (docs/dev/02 §2.25.9), or all by occasion (docs/dev/02 §2.25.13).
	interface Props {
		open: PersonPageData['gifts'];
		waiting: PersonPageData['gifts'];
		ready: PersonPageData['gifts'];
		gifts: PersonPageData['gifts'];
		name: string;
		today: string;
		birth: PartialDate | null;
		/** The day of the person's next occasion, for a gift with no time at all. */
		nextDay: string;
		estimateHref: string;
		rowError: (giftId: string) => string | null;
		onGiven: () => void;
		recipientIsMember: boolean;
		groupOf: (gift: PersonPageData['gifts'][number]) => GroupLink | null;
		givers: GiverChoices;
		householdGivers: ReadonlySet<string>;
		places: string[];
		/** Opens *Record given…* on a passed occasion's day (docs/dev/02 §2.25.14). */
		onRecord: (on: string) => void;
		/** The stock's quiet line or its picker, under the ideas. */
		stock: Snippet;
	}
	let {
		open,
		waiting,
		ready,
		gifts,
		name,
		today,
		birth,
		nextDay,
		estimateHref,
		rowError,
		onGiven,
		recipientIsMember,
		groupOf,
		givers,
		householdGivers,
		places,
		onRecord,
		stock
	}: Props = $props();

	const i18n = useI18n();
	const t = i18n.t;
	const occasions = $derived(byOccasion([...open, ...ready], birth, nextDay));
	let unfolded = $state(false);
</script>

{#snippet rows(list: PersonPageData['gifts'], testid: string)}
	<ul class="flex flex-col" data-testid={testid}>
		{#each list as gift (gift.id)}
			<GiftRow
				{householdGivers}
				{places}
				grouped={occasions !== null}
				{gift}
				{gifts}
				{today}
				{birth}
				{nextDay}
				{estimateHref}
				error={rowError(gift.id)}
				{onGiven}
				{name}
				{recipientIsMember}
				group={groupOf(gift)}
				{givers}
			/>
		{/each}
	</ul>
{/snippet}

{#if occasions}
	{#each occasions as group (group.on)}
		{@const heading = occasionHeading(i18n, group, today)}
		{@const tally = occasionTally(group.gifts)}
		{@const openOnes = group.gifts.filter((gift) => gift.state !== 'bought')}
		{@const boughtOnes = group.gifts.filter((gift) => gift.state === 'bought')}
		<section class="mt-3 first:mt-0" data-testid="gift-occasion">
			<h3 class="flex flex-wrap items-baseline gap-x-2 border-b border-border-subtle pb-1">
				<span class="text-sm font-semibold text-fg">{heading.title}</span>
				{#if heading.near}<span class="text-xs text-fg-muted">{heading.near}</span>{/if}
				{#if group.on !== null}
					<span class="ml-auto text-xs text-fg-muted tabular-nums" data-testid="gift-tally">
						{t('gifts.byOccasion.tally', tally)}
					</span>
				{/if}
			</h3>
			{#if group.on !== null && group.on < today}
				<p class="mt-1.5 text-xs text-fg-muted" data-testid="gift-occasion-over">
					{t('gifts.record.over', { occasion: heading.title })}
					<button
						type="button"
						class="font-medium text-primary underline-offset-2 hover:underline"
						onclick={() => group.on && onRecord(group.on)}
					>
						{t('gifts.record.overLink')}
					</button>
				</p>
			{/if}
			{#if openOnes.length > 0}{@render rows(openOnes, 'gift-ideas')}{/if}
			{#if boughtOnes.length > 0}
				<div class="opacity-70">{@render rows(boughtOnes, 'gift-ready')}</div>
			{/if}
		</section>
	{/each}
{:else if open.length > 0}
	{@render rows(open, 'gift-ideas')}
{:else if waiting.length > 0}
	<p class="py-2 text-sm text-fg-muted">{t('when.allWaiting')}</p>
{:else}
	<p class="py-2 text-sm text-fg-muted">
		{ready.length > 0 ? t('gifts.ideas.allBought', { name }) : t('gifts.ideas.empty', { name })}
	</p>
{/if}

{@render stock()}

{#if ready.length > 0 && occasions === null}
	<h3
		class="mt-3 mb-0.5 text-xs font-semibold tracking-wide text-fg-subtle uppercase"
		data-testid="gift-ready-heading"
	>
		{t('gifts.ready')}<span class="tabular-nums">{` · ${ready.length}`}</span>
	</h3>
	{@render rows(ready, 'gift-ready')}
{/if}

{#if waiting.length > 0}
	<button
		type="button"
		class="mt-2 inline-flex items-center gap-1 text-xs font-semibold tracking-wide text-fg-subtle uppercase hover:text-fg"
		aria-expanded={unfolded}
		onclick={() => (unfolded = !unfolded)}
		data-testid="gift-later"
	>
		<Icon name={unfolded ? 'collapse' : 'expand'} size={12} />{t('when.fold', {
			count: waiting.length
		})}
	</button>
	{#if unfolded}
		<div class="opacity-80">{@render rows(waiting, 'gift-waiting')}</div>
	{/if}
{/if}
