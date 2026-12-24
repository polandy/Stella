<script lang="ts">
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import type { ListState } from '#lib/gifts/christmas-list.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { contactSectionPath } from '#lib/people/sections.js';

	// Read-only: the household's working list of who gets what for Christmas (docs/dev/02 §2.25.18).
	interface Row {
		contactId: string;
		name: string;
		firstName: string;
		avatarPhotoId: string | null;
		state: ListState;
		gifts: { id: string; title: string; state: string }[];
		lastYear: string | null;
	}
	interface Props {
		christmas: {
			eve: string;
			daysUntil: number;
			people: Row[];
			counts: { ready: number; toBuy: number; nothing: number };
		};
	}
	let { christmas }: Props = $props();

	const i18n = useI18n();
	const t = i18n.t;

	const day = $derived(
		new Date(christmas.eve).toLocaleDateString(i18n.intlLocale, {
			weekday: 'short',
			day: 'numeric',
			month: 'short',
			timeZone: 'UTC'
		})
	);
	const distance = $derived(
		christmas.daysUntil === 0
			? t('when.chip.today')
			: christmas.daysUntil === 1
				? t('when.chip.tomorrow')
				: t('dates.inDays', { days: christmas.daysUntil })
	);
	const segments = $derived(
		[
			{ key: 'ready', n: christmas.counts.ready, tone: 'bg-success' },
			{ key: 'toBuy', n: christmas.counts.toBuy, tone: 'bg-warning' },
			{ key: 'nothing', n: christmas.counts.nothing, tone: 'bg-danger' }
		].filter((segment) => segment.n > 0)
	);
	const chip: Record<ListState, string> = {
		nothing: 'bg-danger-soft text-fg',
		toBuy: 'bg-warning-soft text-fg',
		ready: 'bg-success/15 text-success-text'
	};

	function line(row: Row): string {
		if (row.state === 'ready') {
			const titles = row.gifts.filter((gift) => gift.state === 'bought').map((gift) => gift.title);
			return t('gifts.christmas.readyLine', { titles: titles.join(', ') });
		}
		if (row.state === 'toBuy') return t('gifts.christmas.ideasOnly', { count: row.gifts.length });
		return row.lastYear === null
			? t('gifts.christmas.nothingYet')
			: t('gifts.christmas.nothingLastYear', { title: row.lastYear });
	}
</script>

<section
	class="rounded-app bg-card p-4 shadow-card"
	data-testid="gift-christmas"
	aria-label={t('gifts.christmas.title')}
>
	<h2 class="border-b border-border-subtle pb-1">
		<span class="block font-semibold text-fg">{t('gifts.christmas.title')}</span>
		<span class="block text-xs text-fg-muted">{day} · {distance}</span>
	</h2>
	{#if christmas.people.length === 0}
		<p class="mt-2 text-sm text-fg-muted" data-testid="gift-christmas-empty">
			{t('gifts.christmas.empty')}
		</p>
	{:else}
		<div
			class="mt-3 flex h-2 w-full overflow-hidden rounded-full"
			role="img"
			aria-label={t('gifts.christmas.barLabel', christmas.counts)}
			data-testid="gift-christmas-bar"
		>
			{#each segments as segment (segment.key)}
				<span class={segment.tone} style="width: {(segment.n * 100) / christmas.people.length}%"
				></span>
			{/each}
		</div>
		<p class="mt-1.5 text-xs text-fg-muted tabular-nums" data-testid="gift-christmas-counts">
			{t('gifts.christmas.counts', christmas.counts)}
		</p>
		<ul class="mt-1">
			{#each christmas.people as row (row.contactId)}
				<li
					class="border-t border-border-subtle first:border-t-0"
					data-testid="gift-christmas-person"
				>
					<a
						href={contactSectionPath(row.contactId, 'gifts')}
						class="hover:bg-surface-muted flex min-h-11 items-center gap-2 py-1.5"
					>
						<Avatar
							id={row.contactId}
							name={row.name}
							avatarPhotoId={row.avatarPhotoId}
							size={28}
						/>
						<span class="min-w-0 flex-1">
							<span class="block truncate font-medium text-fg" title={row.name}>
								{row.firstName}
							</span>
							<span class="block truncate text-sm text-fg-muted">{line(row)}</span>
						</span>
						<span
							class="shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold {chip[row.state]}"
							data-testid="gift-christmas-chip"
						>
							{t(`gifts.christmas.state.${row.state}`)}
						</span>
					</a>
				</li>
			{/each}
		</ul>
	{/if}
</section>
