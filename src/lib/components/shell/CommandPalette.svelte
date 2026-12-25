<script lang="ts">
	import PersonRowLines from '#lib/components/people/PersonRowLines.svelte';
	import { goto } from '$app/navigation';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import PrivateMark from '#lib/components/ui/PrivateMark.svelte';
	import Veil from '#lib/components/ui/Veil.svelte';
	import { syncModal } from '#lib/components/ui/modal.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import {
		paletteHint,
		paletteLabels,
		paletteRows,
		paletteSections,
		type PaletteGroup,
		type PalettePerson,
		type PaletteRow,
		type PaletteStep
	} from '#lib/ui/command-palette.js';
	import { keepSelection } from '#lib/ui/palette-selection.js';
	import { START, type PaletteCommand } from '#lib/ui/palette-registry.js';
	import { quickHits, quickState, type QuickState } from '#lib/search/quick-hits.js';
	import { usePeopleContext } from '#lib/people/context.svelte.js';
	import { deviceStorage, openedHere } from '#lib/share/opened-here.js';
	import { tick, untrack } from 'svelte';

	// A native <dialog> for focus trap, Escape and backdrop (docs/dev/05 §5.4), filling a phone's screen; arrows move, Enter follows; resets on every open so a stale query never greets the next keystroke; *Gift idea for …* empties the field to list people, and Backspace in the empty field or the back arrow returns.

	interface Props {
		people: PalettePerson[];
		open: boolean;
		/** What the features offer, ordered (docs/dev/04 §4.3). */
		commands: readonly PaletteCommand[];
		/** The household has an assistant: a typed question may go to *Ask* (docs/dev/02 §2.28.8). */
		ask?: { href: (query: string) => string };
		/** Whose recently opened people an empty palette offers. */
		userId: string;
	}
	let { people, commands, open = $bindable(), ask, userId }: Props = $props();

	let dialog: HTMLDialogElement | undefined = $state();
	let input: HTMLInputElement | undefined = $state();
	let query = $state('');
	let selected = $state(0);
	let shown: PaletteRow[] = [];
	// Only a highlight the member moved is followed by row; an untouched one stays on top.
	let moved = false;
	let step = $state<PaletteStep>(START);
	let recent = $state<string[]>([]);
	let quick = $state<QuickState>(quickState('', 'idle'));

	// The newest typed query is the only one asked; offline nothing is sent (docs/dev/02 §2.9).
	const finder = quickHits({
		fetch: (url, init) => fetch(url, init),
		onChange: (state) => (quick = state),
		online: () => typeof navigator === 'undefined' || navigator.onLine
	});
	function lookUp() {
		if (step === START) finder.ask(query);
		else stopLooking();
	}
	function stopLooking() {
		finder.cancel();
		quick = quickState('', 'idle');
	}

	const t = useTranslate();
	const peopleContext = usePeopleContext();
	const rows = $derived(
		paletteRows(
			query,
			people,
			commands,
			paletteLabels(t, commands, ask),
			peopleContext(),
			step,
			recent,
			step === START ? quick : undefined
		)
	);
	const sections = $derived(
		paletteSections(rows, commands, query, step, step === START ? quick : undefined)
	);
	/** Nothing typed yet: the palette says what can be typed. */
	const untyped = $derived(query.trim() === '' && step === START);

	// An empty palette files its rows under headings (docs/dev/05 §5.4).
	const GROUP_HEADING = $derived<Record<PaletteGroup, string>>({
		new: t('components.palette.groupNew'),
		lists: t('components.palette.groupLists'),
		recent: t('components.palette.recent')
	});

	// A second step asks only whom it is for (docs/dev/05 §5.4).
	const stepQuestion = $derived.by(() => {
		const command = commands.find((c) => 'step' in c && c.step === step);
		return command && 'question' in command ? command.question(t) : '';
	});

	$effect(() => {
		syncModal(dialog, open, () => {
			query = '';
			selected = 0;
			shown = [];
			moved = false;
			step = START;
			stopLooking();
			recent = openedHere(deviceStorage, userId).load();
			void tick().then(() => input?.focus());
		});
	});

	// The highlight stays on the same row when others arrive around it, and on a real row as the list shrinks.
	$effect(() => {
		const next = rows;
		untrack(() => {
			selected = keepSelection(shown, selected, next, moved);
			shown = next;
		});
	});

	function goTo(next: PaletteStep) {
		step = next;
		stopLooking();
		query = '';
		selected = 0;
		shown = [];
		moved = false;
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
			moved = true;
			selected = (selected + 1) % Math.max(1, rows.length);
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			moved = true;
			selected = (selected - 1 + rows.length) % Math.max(1, rows.length);
		} else if (event.key === 'Enter') {
			event.preventDefault();
			const row = rows[selected];
			if (row) follow(row);
		} else if (event.key === 'Backspace' && query === '' && step !== START) {
			event.preventDefault();
			goTo(START);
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
			onpointerenter={() => {
				selected = i;
				moved = true;
			}}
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
			{#if row.kind === 'person'}
				<PersonRowLines {row} />
			{:else if row.kind === 'hit'}
				<span class="flex min-w-0 flex-col">
					<!-- A private moment's words stay blurred, as on the search page (docs/dev/02 §2.10.1). -->
					<Veil
						id={row.veilId ?? row.id}
						isPrivate={row.veilId !== null}
						label={t('privacy.veil.moment')}
						text={row.label}
						textClass="truncate"
						passive
					>
						<span class="block truncate">{row.label}</span>
					</Veil>
					<span class="flex min-w-0 items-center gap-x-2 text-xs text-fg-muted">
						<span class="truncate">{row.line}</span>
						{#if row.veilId}<PrivateMark class="shrink-0" />{/if}
					</span>
				</span>
			{:else}
				<span class="truncate">{row.label}</span>
			{/if}
			{#if row.kind === 'search'}<span class="ml-auto text-xs text-fg-subtle">
					{t('components.palette.kindSearch')}
				</span>{/if}
		</a>
	</li>
{/snippet}

<dialog
	bind:this={dialog}
	onclose={() => {
		stopLooking();
		open = false;
	}}
	onclick={(e) => e.target === dialog && (open = false)}
	aria-label={t('components.palette.jumpTo')}
	class="m-0 w-full max-w-lg self-start justify-self-center rounded-app border border-border bg-card p-0 text-fg shadow-pop backdrop:bg-bg-sunken/70 backdrop:backdrop-blur-sm max-md:inset-0 max-md:h-dvh max-md:max-h-none max-md:max-w-none max-md:rounded-none max-md:border-0 max-md:open:flex max-md:open:flex-col md:mt-[12vh]"
>
	<div class="flex items-center gap-2.5 border-b border-border-subtle px-3.5 py-3">
		{#if step === START}
			<Icon name="search" size={16} />
		{:else}
			<button
				type="button"
				onclick={() => goTo(START)}
				aria-label={t('components.palette.back')}
				class="-m-1 grid place-items-center rounded-control p-1 text-fg-muted hover:text-fg"
			>
				<Icon name="back" size={16} />
			</button>
		{/if}
		<input
			bind:this={input}
			bind:value={query}
			oninput={() => {
				selected = 0;
				shown = [];
				moved = false;
				lookUp();
			}}
			onkeydown={onKeydown}
			type="text"
			role="combobox"
			aria-expanded={rows.length > 0}
			aria-autocomplete="list"
			placeholder={step === START ? t('components.palette.placeholder') : stepQuestion}
			aria-label={step === START ? t('components.palette.inputLabel') : stepQuestion}
			aria-controls="palette-rows"
			aria-activedescendant={rows[selected]
				? `palette-${rows[selected].kind}-${rows[selected].id}`
				: undefined}
			autocomplete="off"
			class="min-w-0 flex-1 bg-transparent text-base text-fg placeholder:text-fg-subtle focus-visible:outline-none md:text-[15px]"
		/>
		<kbd
			class="rounded border border-border px-1.5 text-xs font-medium text-fg-subtle max-md:hidden"
		>
			esc
		</kbd>
		<button
			type="button"
			onclick={() => (open = false)}
			class="-my-2 rounded-control px-2 text-sm font-medium text-primary md:hidden pointer-coarse:min-h-11 pointer-coarse:min-w-11"
		>
			{t('components.palette.close')}
		</button>
	</div>
	<ul
		id="palette-rows"
		role="listbox"
		class="max-h-[60vh] overflow-y-auto p-1.5 max-md:max-h-none max-md:min-h-0 max-md:flex-1"
	>
		{#each sections as section, i (section.group ?? `rows-${i}`)}
			<!-- Between the recently opened people and the commands. -->
			{#if untyped && section.group === 'new'}
				<li role="presentation" class="px-2.5 py-2 text-sm text-fg-muted">
					{t(paletteHint(people))}
				</li>
			{/if}
			{#if section.group === 'nomatch'}
				<li role="presentation" class="px-2.5 pt-2 text-sm break-words text-fg-muted">
					{t('components.palette.noMatch', { query: query.trim() })}
				</li>
				<li role="presentation" class="px-2.5 pb-1 text-sm text-fg-muted">
					{t('components.palette.noMatchHint')}
				</li>
				{#each section.rows as row (row.kind + row.id)}
					{@render option(row, rows.indexOf(row))}
				{/each}
			{:else if section.group === 'records'}
				<li role="none">
					<ul role="group" aria-labelledby="palette-group-records">
						<li
							role="presentation"
							id="palette-group-records"
							class="px-2.5 pt-2 pb-1 text-xs font-medium text-fg-muted"
						>
							{t('components.palette.inRecords')}
						</li>
						{#if section.notice}
							<li
								role="presentation"
								class="flex min-h-9 items-center px-2.5 text-sm text-fg-muted"
							>
								{section.notice === 'searching'
									? t('components.palette.searching')
									: t('components.palette.searchFailed')}
							</li>
						{/if}
						{#each section.rows as row (row.kind + row.id)}
							{@render option(row, rows.indexOf(row))}
						{/each}
					</ul>
				</li>
			{:else if section.group}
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
