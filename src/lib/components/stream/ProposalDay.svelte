<script lang="ts">
	import DateField from '#lib/components/ui/DateField.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import { distanceOf, fullDay } from '#lib/assistant/when.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';

	// The day a given gift is filed on (docs/dev/02 §2.28.4): the full date and its distance, another year in one tap, any other day behind the calendar button.

	interface Props {
		day: string;
		/** The same day in the years offered; empty when no year is open. */
		years: readonly string[];
		today: string;
		disabled: boolean;
		onpick: (day: string) => void;
	}
	let { day, years, today, disabled, onpick }: Props = $props();

	const i18n = useI18n();
	const t = i18n.t;
	const uid = $props.id();
	let picking = $state(false);

	// The field keeps its own segments, so it closes rather than show the year left behind.
	function pickYear(chosen: string) {
		picking = false;
		onpick(chosen);
	}

	const CHIP =
		'tap-target inline-flex min-h-8 items-center rounded-full border px-2.5 text-xs text-fg hover:bg-primary-soft disabled:opacity-60';
</script>

<div class="flex min-w-0 basis-full flex-col gap-1" data-testid="proposal-day">
	<p class="text-sm text-fg">
		{fullDay(i18n, day)}
		<span class="text-xs text-fg-muted">· {distanceOf(i18n, day, today)}</span>
	</p>
	<div class="flex flex-wrap items-center gap-2">
		{#if years.length > 0}
			<div class="flex flex-wrap gap-2" role="group" aria-label={t('assistant.year')}>
				{#each years as other (other)}
					<button
						type="button"
						{disabled}
						aria-pressed={other === day}
						onclick={() => pickYear(other)}
						class="{CHIP} {other === day
							? 'border-primary bg-primary-soft font-semibold'
							: 'border-border bg-card'}"
					>
						{other.slice(0, 4)}
					</button>
				{/each}
			</div>
		{/if}
		<button
			type="button"
			{disabled}
			aria-label={t('assistant.pickDay')}
			aria-expanded={picking}
			aria-controls={`${uid}-day`}
			onclick={() => (picking = !picking)}
			class="{CHIP} border-border bg-card"
		>
			<Icon name="calendar" size={14} />
		</button>
	</div>
	{#if picking && !disabled}
		<div id={`${uid}-day`}>
			<DateField
				label={t('assistant.day')}
				bind:value={() => day, (picked) => picked && onpick(picked)}
				required
			/>
		</div>
	{/if}
</div>
