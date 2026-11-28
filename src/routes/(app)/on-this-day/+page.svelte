<script lang="ts">
	import MemoryPhotos from '#lib/components/memories/MemoryPhotos.svelte';
	import MemoryRow from '#lib/components/memories/MemoryRow.svelte';
	import { ImmichMemories } from '#lib/components/memories/immich-memories.svelte.js';
	import Button from '#lib/components/ui/Button.svelte';
	import DateField from '#lib/components/ui/DateField.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import { dayLabel } from '#lib/dates/labels.js';
	import { addDays } from '#lib/dates/month.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { MEMORY_STRIP_CAP } from '#lib/memories/memories.js';
	import { memoryCardsWithImmich } from '#lib/memories/immich.js';
	import { untrack } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import type { PageData } from './$types';

	/*
	 * Every memory of a day's date in earlier years (docs/dev/02 §2.12.1), newest year first. The
	 * picker walks a day back or on, or jumps to any day up to today; Home's band leads here.
	 * Immich's photos of the day join the cards once it answers, a year only Immich has its own.
	 */
	let { data }: { data: PageData } = $props();

	const immich = new ImmichMemories();
	$effect(() => {
		if (!data.immichLibrary) return;
		// The teardown forgets the day, so a late answer for it is dropped.
		return immich.load(data.day);
	});
	const cards = $derived(memoryCardsWithImmich(data.years, immich.years, data.day));
	const waiting = $derived(immich.phase === 'loading');

	const i18n = useI18n();
	const t = i18n.t;
	const monthDay = $derived(dayLabel(i18n, `--${data.day.slice(5)}`));
	const isToday = $derived(data.day === data.today);
	const hrefFor = (day: string) =>
		day === data.today ? '/on-this-day' : `/on-this-day?day=${day}`;

	/*
	 * The day in the picker's segments; empty while they do not make a day up to today. It is
	 * visited when a segment is committed — a month chosen, a day or year left or entered — not
	 * on each key, so typing *12* does not first open the 1st.
	 */
	let picked = $state(untrack(() => data.day));
	// The field seeds itself once; a day reached by the chevrons or *Today* starts it afresh.
	let fieldGeneration = $state(0);
	afterNavigate(() => {
		if (picked === data.day) return;
		picked = data.day;
		fieldGeneration += 1;
	});
	function visitPicked(event: Event) {
		event.preventDefault();
		if (picked !== '' && picked !== data.day) void goto(hrefFor(picked), { reset: false });
	}
	const STEP =
		'inline-flex size-9 items-center justify-center rounded-app text-fg-muted hover:bg-card hover:text-fg';
</script>

<svelte:head><title>{t('common.pageTitle', { page: t('memories.title') })}</title></svelte:head>

<main class="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-6 md:px-6 md:py-10">
	<header class="flex flex-col gap-1">
		<h1 class="flex items-center gap-2 text-2xl font-semibold text-fg">
			<Icon name="memories" size={20} />{t('memories.title')}
		</h1>
		<p class="text-sm text-fg-muted">{t('memories.page.intro', { day: monthDay })}</p>
	</header>

	<!-- A GET form: the day lives in the address, and the chevrons are plain links. -->
	<form
		method="GET"
		class="flex flex-wrap items-center gap-1"
		data-testid="memory-day-picker"
		onchange={visitPicked}
		onsubmit={visitPicked}
	>
		<a href={hrefFor(addDays(data.day, -1))} class={STEP} aria-label={t('memories.page.earlier')}>
			<Icon name="back" size={16} />
		</a>
		{#key fieldGeneration}
			<DateField name="day" bind:value={picked} max={data.today} label={t('memories.page.day')} />
		{/key}
		{#if isToday}
			<span class="{STEP} opacity-40" aria-hidden="true"><Icon name="forward" size={16} /></span>
		{:else}
			<a href={hrefFor(addDays(data.day, 1))} class={STEP} aria-label={t('memories.page.later')}>
				<Icon name="forward" size={16} />
			</a>
			<a href="/on-this-day" class="px-2 text-sm font-medium text-link hover:underline">
				{t('memories.page.today')}
			</a>
		{/if}
	</form>

	{#if cards.length || waiting}
		{#each cards as year (year.year)}
			<section
				class="flex flex-col gap-2 rounded-app bg-card px-4 py-3 shadow-card"
				aria-labelledby="memory-year-{year.year}"
				data-testid="memory-year"
			>
				<h2 id="memory-year-{year.year}" class="text-sm font-semibold text-fg">
					{t('memories.yearsAgo', { count: year.yearsAgo })}
					<span class="font-normal text-fg-subtle">· {year.year}</span>
				</h2>
				{#if year.photos.length || year.immich}
					<MemoryPhotos photos={year.photos} immich={year.immich?.photos} years={false} />
				{/if}
				{#if year.immich && year.immich.photos.length < year.immich.total}
					{@const shown = year.immich}
					<div class="flex justify-center">
						<Button
							variant="secondary"
							size="sm"
							disabled={immich.loadingMore === shown.year}
							onclick={() => immich.showMore(shown.year)}
							data-testid="memory-immich-more"
						>
							{t('immich.strip.showMore')}
						</Button>
					</div>
				{/if}
				{#if year.rows.length}
					<ul class="flex flex-col">
						{#each year.rows as row (row.kind + row.id)}<MemoryRow {row} />{/each}
					</ul>
				{/if}
			</section>
		{/each}
		{#if waiting}
			<section
				class="flex flex-col gap-2 rounded-app bg-card px-4 py-3 shadow-card"
				aria-busy="true"
				data-testid="memory-immich-loading"
			>
				<h2 class="text-sm font-semibold text-fg-muted">{t('memories.page.immichLoading')}</h2>
				<MemoryPhotos photos={[]} holds={MEMORY_STRIP_CAP} years={false} />
			</section>
		{/if}
	{:else}
		<EmptyState icon="memories" title={t('memories.page.empty', { day: monthDay })} />
	{/if}
</main>
