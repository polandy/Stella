<script lang="ts">
	import type { Snippet } from 'svelte';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import type { AheadRow } from '#lib/calendar/this-week.js';
	import { occasionLabel, whenLabel, type Occasion } from '#lib/dates/labels.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';

	// A date of the *This week* card as one link to its person (docs/dev/design/screens/home.md).
	interface DateOfPerson extends Occasion {
		contactId: string;
		contactName: string;
		avatarPhotoId: string | null;
		date: string;
		daysUntil: number;
		giftIdeas: number;
		readyGifts: readonly string[];
	}
	interface Props {
		row: AheadRow<{ date: DateOfPerson }>;
		avatar?: boolean;
		/** On the person's own page: the occasion alone, and where the row leads. */
		what?: string;
		href?: string;
		end?: Snippet;
	}
	let { row, avatar = true, what, href, end }: Props = $props();

	const i18n = useI18n();
	const t = i18n.t;
	const date = $derived(row.item.date);
	const gift = $derived(
		date.readyGifts.length > 0
			? t('home.ready', { titles: date.readyGifts.join(', ') })
			: date.giftIdeas > 0
				? t('home.giftIdeasNothingBought', { count: date.giftIdeas })
				: t('home.giftNothingYet')
	);
</script>

<a
	href={href ?? `/contacts/${date.contactId}`}
	class="flex min-h-11 items-center gap-2.5 rounded-app px-1.5 py-1.5 hover:bg-bg"
>
	{#if avatar}
		<Avatar
			id={date.contactId}
			name={date.contactName}
			avatarPhotoId={date.avatarPhotoId}
			size={28}
		/>
	{/if}
	<span class="min-w-0 flex-1 break-words">
		<span class="block text-sm font-medium {row.tone === 'bad' ? 'text-danger' : 'text-fg'}">
			{what ?? `${date.contactName} ${occasionLabel(i18n, date)}`}
		</span>
		<span class="block text-xs text-fg-muted">
			{whenLabel(i18n, date.daysUntil, date.date)}
			<span aria-hidden="true">·</span>
			{gift}
		</span>
	</span>
	{#if row.tone === 'bad' || row.tone === 'warn'}
		<span
			class="inline-flex min-h-6 shrink-0 items-center rounded-full px-2 text-xs font-medium {row.tone ===
			'bad'
				? 'bg-danger-soft text-danger'
				: 'bg-warning-soft text-fg'}"
		>
			{t('home.noGift')}
		</span>
	{/if}
	{@render end?.()}
	<span class="shrink-0 text-fg-muted"><Icon name="forward" size={14} /></span>
</a>
