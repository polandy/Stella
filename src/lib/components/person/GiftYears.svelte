<script lang="ts">
	import type { PartialDate } from '#lib/dates/partial-date.js';
	import { byYear } from '#lib/gifts/card.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import GiftRow from './GiftRow.svelte';
	import type { GiverChoices, GroupLink, PersonPageData } from './types';

	// The *Given* and *Received* tabs, by year (docs/dev/02 §2.25).
	interface Props {
		list: PersonPageData['gifts'];
		gifts: PersonPageData['gifts'];
		today: string;
		birth: PartialDate | null;
		nextDay: string;
		estimateHref: string;
		rowError: (giftId: string) => string | null;
		onGiven: () => void;
		name: string;
		recipientIsMember: boolean;
		groupOf: (gift: PersonPageData['gifts'][number]) => GroupLink | null;
		givers: GiverChoices;
		householdGivers: ReadonlySet<string>;
		places: string[];
	}
	let {
		list,
		gifts,
		today,
		birth,
		nextDay,
		estimateHref,
		rowError,
		onGiven,
		name,
		recipientIsMember,
		groupOf,
		givers,
		householdGivers,
		places
	}: Props = $props();

	const t = useI18n().t;
</script>

{#if list.length === 0}
	<p class="py-2 text-sm text-fg-muted">{t('gifts.given.empty')}</p>
{:else}
	{#each byYear(list) as year (year.year)}
		<h3 class="mt-3 mb-0.5 text-xs font-semibold tracking-wide text-fg-subtle uppercase first:mt-0">
			{year.year}
		</h3>
		<ul class="flex flex-col" data-testid="gift-year">
			{#each year.gifts as gift (gift.id)}
				<GiftRow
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
					{householdGivers}
					{places}
				/>
			{/each}
		</ul>
	{/each}
{/if}
