<script lang="ts">
	import FormerlyMark from '#lib/components/people/FormerlyMark.svelte';
	import FoundByJobMark from '#lib/components/people/FoundByJobMark.svelte';
	import JobLine from '#lib/components/people/JobLine.svelte';
	import { goto } from '$app/navigation';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import { syncModal } from '#lib/components/ui/modal.js';
	import NamesakeLine from '#lib/components/ui/NamesakeLine.svelte';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import {
		paletteLabels,
		paletteRows,
		paletteSections,
		type PaletteGroup,
		type PalettePerson,
		type PaletteRow,
		type PaletteStep
	} from '#lib/ui/command-palette.js';
	import { usePeopleContext } from '#lib/people/context.svelte.js';
	import { tick, untrack } from 'svelte';

	/*
	 * ⌘K (docs/dev/05 §5.4). A native <dialog> so focus trapping, Escape and the backdrop come
	 * from the platform; the rows come from the pure `paletteRows`, this only draws and
	 * navigates. Arrow keys move, Enter follows, and the list resets on every open so a stale
	 * query from last time never greets the next keystroke.
	 *
	 * *Gift idea for …* asks a second question in the same dialog: the field empties and the
	 * list becomes the people the idea could be for. Backspace in the empty field, or the back
	 * arrow in front of it, returns to the start.
	 */

	interface Props {
		people: PalettePerson[];
		open: boolean;
		/** The household has an assistant: a typed question may go to *Ask* (docs/dev/02 §2.28.8). */
		assistant?: boolean;
	}
	let { people, open = $bindable(), assistant = false }: Props = $props();

	let dialog: HTMLDialogElement | undefined = $state();
	let input: HTMLInputElement | undefined = $state();
	let query = $state('');
	let selected = $state(0);
	let step = $state<PaletteStep>('start');

	const t = useTranslate();
	const peopleContext = usePeopleContext();
	const rows = $derived(
		paletteRows(query, people, paletteLabels(t, { assistant }), peopleContext(), step)
	);
	const sections = $derived(paletteSections(rows, query, step));

	// An empty palette files its rows under headings (docs/dev/05 §5.4).
	const GROUP_HEADING = $derived<Record<PaletteGroup, string>>({
		new: t('components.palette.groupNew'),
		lists: t('components.palette.groupLists'),
		people: t('components.palette.groupPeople')
	});

	// A second step asks only whom it is for (docs/dev/05 §5.4).
	const STEP_QUESTION = $derived({
		giftIdea: t('components.palette.giftIdeaFor'),
		giftForSeveral: t('components.palette.giftForSeveralFrom'),
		todo: t('components.palette.todoForWhom'),
		plan: t('components.palette.planWithWhom'),
		brief: t('components.palette.briefForWhom')
	});

	$effect(() => {
		syncModal(dialog, open, () => {
			query = '';
			selected = 0;
			step = 'start';
			void tick().then(() => input?.focus());
		});
	});

	// Keep the highlight on a real row when the query shrinks the list under it. Only the rows
	// are watched: every other write to `selected` already lands on a row.
	$effect(() => {
		const last = Math.max(0, rows.length - 1);
		untrack(() => {
			if (selected > last) selected = last;
		});
	});

	function goTo(next: PaletteStep) {
		step = next;
		query = '';
		selected = 0;
		input?.focus();
	}

	function follow(row: PaletteRow) {
		if (row.kind === 'step') return goTo(row.step);
		open = false;
		void goto(row.href);
	}

	function onKeydown(event: KeyboardEvent) {
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			selected = (selected + 1) % Math.max(1, rows.length);
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			selected = (selected - 1 + rows.length) % Math.max(1, rows.length);
		} else if (event.key === 'Enter') {
			event.preventDefault();
			const row = rows[selected];
			if (row) follow(row);
		} else if (event.key === 'Backspace' && query === '' && step !== 'start') {
			event.preventDefault();
			goTo('start');
		}
	}
</script>

{#snippet option(row: PaletteRow, i: number)}
	<!-- The link itself is the option: an option may not hold an interactive child. -->
	<li role="none">
		<a
			id="palette-{row.kind}-{row.id}"
			role="option"
			aria-selected={i === selected}
			href={row.kind === 'step' ? undefined : row.href}
			onclick={(e) => {
				e.preventDefault();
				follow(row);
			}}
			onpointerenter={() => (selected = i)}
			tabindex="-1"
			class="flex items-center gap-2.5 rounded-control px-2.5 py-2 text-sm text-fg aria-selected:bg-primary-soft"
		>
			{#if row.kind === 'person'}
				<Avatar id={row.id} name={row.label} avatarPhotoId={row.avatarPhotoId} size={24} />
			{:else}
				<span class="grid size-6 place-items-center text-fg-subtle">
					<Icon name={row.icon} size={15} />
				</span>
			{/if}
			{#if row.kind === 'person' && (row.distinction || row.job)}
				<span class="min-w-0">
					<span class="block truncate">
						{row.label}<FormerlyMark name={row.formerly} /><FoundByJobMark found={row.foundByJob} />
					</span>
					{#if row.distinction}<NamesakeLine distinction={row.distinction} />{/if}
					<JobLine job={row.job} small />
				</span>
			{:else}
				<span class="truncate">
					{row.label}{#if row.kind === 'person'}<FormerlyMark name={row.formerly} /><FoundByJobMark
							found={row.foundByJob}
						/>{/if}
				</span>
			{/if}
			{#if row.kind !== 'person'}<span class="ml-auto text-xs text-fg-subtle">
					{row.kind === 'search'
						? t('components.palette.kindSearch')
						: t('components.palette.kindAction')}
				</span>{/if}
		</a>
	</li>
{/snippet}

<dialog
	bind:this={dialog}
	onclose={() => (open = false)}
	onclick={(e) => e.target === dialog && (open = false)}
	aria-label={t('components.palette.jumpTo')}
	class="m-0 w-full max-w-lg self-start justify-self-center rounded-app border border-border bg-card p-0 text-fg shadow-pop backdrop:bg-bg-sunken/70 backdrop:backdrop-blur-sm max-sm:max-w-none max-sm:rounded-b-none sm:mt-[12vh]"
>
	<div class="flex items-center gap-2.5 border-b border-border-subtle px-3.5 py-3">
		{#if step === 'start'}
			<Icon name="search" size={16} />
		{:else}
			<button
				type="button"
				onclick={() => goTo('start')}
				aria-label={t('components.palette.back')}
				class="-m-1 grid place-items-center rounded-control p-1 text-fg-muted hover:text-fg"
			>
				<Icon name="back" size={16} />
			</button>
		{/if}
		<input
			bind:this={input}
			bind:value={query}
			oninput={() => (selected = 0)}
			onkeydown={onKeydown}
			type="text"
			role="combobox"
			aria-expanded={rows.length > 0}
			aria-autocomplete="list"
			placeholder={step === 'start' ? t('components.palette.placeholder') : STEP_QUESTION[step]}
			aria-label={step === 'start' ? t('components.palette.jumpTo') : STEP_QUESTION[step]}
			aria-controls="palette-rows"
			aria-activedescendant={rows[selected]
				? `palette-${rows[selected].kind}-${rows[selected].id}`
				: undefined}
			autocomplete="off"
			class="min-w-0 flex-1 bg-transparent text-[15px] text-fg placeholder:text-fg-subtle focus-visible:outline-none"
		/>
		<kbd class="rounded border border-border px-1.5 text-[10px] font-medium text-fg-subtle">
			esc
		</kbd>
	</div>
	<ul id="palette-rows" role="listbox" class="max-h-[60vh] overflow-y-auto p-1.5">
		{#each sections as section (section.group ?? 'all')}
			{#if section.group}
				<li role="none">
					<ul role="group" aria-labelledby="palette-group-{section.group}">
						<li
							role="presentation"
							id="palette-group-{section.group}"
							class="px-2.5 pt-2 pb-1 text-xs font-medium text-fg-muted"
						>
							{GROUP_HEADING[section.group]}
						</li>
						{#each section.rows as row (row.kind + row.id)}
							{@render option(row, rows.indexOf(row))}
						{/each}
					</ul>
				</li>
			{:else}
				{#each section.rows as row (row.kind + row.id)}
					{@render option(row, rows.indexOf(row))}
				{/each}
			{/if}
		{:else}
			<li role="presentation" class="px-2.5 py-4 text-center text-sm text-fg-muted">
				{t('components.palette.empty')}
			</li>
		{/each}
	</ul>
</dialog>
