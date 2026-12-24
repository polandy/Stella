<script lang="ts">
	import Icon from '#lib/components/ui/Icon.svelte';
	import type { Tone } from '#lib/calendar/this-week.js';
	import { whenLabel } from '#lib/dates/labels.js';
	import { christmasWording } from '#lib/gifts/christmas-wording.js';
	import type { OccasionSummary } from '#lib/gifts/occasion-summary.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';

	// Christmas in the *This week* card as one link to the gifts by occasion (docs/dev/design/screens/home.md).
	interface Props {
		christmas: OccasionSummary & { date: string; daysUntil: number };
		tone: Tone;
		class?: string;
	}
	let { christmas, tone, class: className = '' }: Props = $props();

	const i18n = useI18n();
	const t = i18n.t;

	const badge = $derived(
		tone === 'bad'
			? 'bg-danger-soft text-danger'
			: tone === 'warn'
				? 'bg-warning-soft text-warning'
				: tone === 'ok'
					? 'bg-success/10 text-success-text'
					: 'bg-bg-sunken text-fg-muted'
	);

	const wording = $derived(christmasWording(t, christmas));
	const chipClass = $derived(
		!wording.chip?.open
			? 'bg-success/10 text-success-text'
			: tone === 'bad'
				? 'bg-danger-soft text-danger'
				: 'bg-warning-soft text-fg'
	);
</script>

<a
	href="/gifts?view=occasion"
	class="flex min-h-11 items-center gap-2.5 rounded-app px-1.5 py-1.5 hover:bg-bg {className}"
>
	<span class="flex size-7 shrink-0 items-center justify-center rounded-full {badge}">
		<Icon name="gift" size={16} />
	</span>
	<span class="min-w-0 flex-1 break-words">
		<span class="block text-sm font-medium text-fg">
			{t('home.christmas', { when: whenLabel(i18n, christmas.daysUntil, christmas.date) })}
		</span>
		<span class="block text-xs text-fg-muted">{wording.line}</span>
	</span>
	{#if wording.chip}
		<span
			class="inline-flex min-h-6 shrink-0 items-center rounded-full px-2 text-xs font-medium {chipClass}"
		>
			{wording.chip.text}
		</span>
	{/if}
	<span class="shrink-0 text-fg-muted"><Icon name="forward" size={14} /></span>
</a>
