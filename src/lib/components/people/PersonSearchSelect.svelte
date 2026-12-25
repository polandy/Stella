<script lang="ts">
	import { FIELD_FRAME } from '#lib/components/ui/field.js';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import PersonQuickAdd from '#lib/components/people/PersonQuickAdd.svelte';
	import PersonSearchOptions from '#lib/components/people/PersonSearchOptions.svelte';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import { usePeopleContext } from '#lib/people/context.svelte.js';
	import { tellApart } from '#lib/people/namesakes.js';
	import { isNameWorthCreating } from '#lib/people/new-person.js';
	import {
		filterPeople,
		queryAfterPick,
		stillNeedsAPick,
		type SelectablePerson
	} from '#lib/people/select.js';
	import { watchPlacement } from '#lib/people/panel-placement.svelte.js';
	import type { PanelPlacement } from '#lib/people/panel-placement.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { BLUR_CLOSE_MS } from '#lib/components/ui/blur-close.js';

	// A filtering person picker posting the hidden fields a `<select>` would; with `allowCreate` an unknown name becomes a create option (docs/dev/02 §2.2.2).

	interface Props {
		people: SelectablePerson[];
		name: string;
		/** Chosen person ids. Bind this; the component only appends to or replaces it. */
		selectedIds?: string[];
		/** Multiple people, kept as removable chips, vs. one that replaces the current pick. */
		multiple?: boolean;
		/** With `multiple`: keep the search after a pick, so a surname keeps listing the family. */
		keepSearch?: boolean;
		/** Offer creating a person from the typed name, for pickers where a stranger belongs. */
		allowCreate?: boolean;
		/** From what the form already says, e.g. "Child of Hans Meyer" (docs/dev/02 §2.2.3). */
		suggestedDescription?: string;
		/** Called with the person a pick lands on, for a form that reads more off them than the id. */
		onPick?: (person: SelectablePerson) => void;
		/** Called with someone the create panel just made, before the pick lands on them. */
		onCreate?: (person: SelectablePerson) => void;
		/** With `multiple`: null for no limit; at the limit the search closes and says `fullPlaceholder`; chips beyond it stay, for the form to explain. */
		max?: number | null;
		/** With `multiple`: the fewest chips the field keeps; that many have no ×. */
		min?: number;
		/** What the closed search says once `max` is reached. */
		fullPlaceholder?: string;
		/** Chips to mark as refused — the form says why under the field (docs/dev/02 §2.4). */
		markedIds?: readonly string[];
		/** Read out on a marked chip, after the name. */
		markedLabel?: string;
		/** The hints under the field, for the search to be described by. */
		describedBy?: string | undefined;
		/** A form refused the field: focus alone leaves the list closed, so the reason shows. */
		invalid?: boolean;
		id?: string;
		required?: boolean;
		placeholder?: string;
		class?: string;
	}
	let {
		people,
		name,
		selectedIds = $bindable([]),
		multiple = false,
		keepSearch = false,
		allowCreate = false,
		suggestedDescription = '',
		onPick,
		onCreate,
		max = null,
		min = 0,
		fullPlaceholder,
		markedIds = [],
		markedLabel = '',
		describedBy,
		invalid = false,
		id,
		required = false,
		placeholder,
		class: className = ''
	}: Props = $props();

	const t = useTranslate();
	const removals = useRemovals();
	// A picker without an `id` of its own still needs one to tie its list to its field.
	const uid = $props.id();
	const baseId = $derived(id ?? uid);
	const listboxId = $derived(`${baseId}-listbox`);
	const optionId = (i: number) => `${baseId}-option-${i}`;
	const createOptionId = $derived(`${baseId}-create`);

	let query = $state('');
	let open = $state(false);
	let highlighted = $state(0);
	let input: HTMLInputElement | undefined = $state();
	let root: HTMLDivElement | undefined = $state();

	/** People named through this picker: the `people` prop is whatever the last load carried. */
	let addedHere = $state<SelectablePerson[]>([]);
	let creating = $state(false);

	const knownPeople = $derived([...people, ...addedHere]);
	const byId = $derived(new Map(knownPeople.map((p) => [p.id, p])));
	/** Which Thomas is which, over everyone offered — a namesake out of sight is still one. */
	const peopleContext = usePeopleContext();
	const namesakes = $derived(tellApart(knownPeople, peopleContext()));
	const chosen = $derived(selectedIds.map((pid) => byId.get(pid)).filter((p) => p !== undefined));
	const full = $derived(multiple && max !== null && selectedIds.length >= max);
	const pickable = $derived(
		multiple ? knownPeople.filter((p) => !selectedIds.includes(p.id)) : knownPeople
	);
	const matches = $derived(open ? filterPeople(query, pickable) : []);
	const showCreate = $derived(open && allowCreate && isNameWorthCreating(query));
	/** The keyboard's world: the people, then the create row when it is offered. */
	const optionCount = $derived(matches.length + (showCreate ? 1 : 0));
	const createIndex = $derived(matches.length);
	const offerAll = $derived(
		multiple &&
			query.trim() !== '' &&
			matches.length > 1 &&
			(max === null || selectedIds.length + matches.length <= max)
	);

	// The create panel survives the input's blur, so a pointer outside the picker closes it.

	let placement = $state<PanelPlacement>({ side: 'below', maxHeight: 224 });

	// A tap beside the picker closes the list and keeps the picks; the list follows the field.
	$effect(() => {
		if (!open || !root) return;
		const field = root;
		const closeOnOutside = (event: PointerEvent) => {
			if (field.contains(event.target as Node)) return;
			creating = false;
			open = false;
		};
		document.addEventListener('pointerdown', closeOnOutside, true);
		const stop = watchPlacement(field, (next) => {
			if (next) placement = next;
			else open = false;
		});
		return () => {
			document.removeEventListener('pointerdown', closeOnOutside, true);
			stop();
		};
	});

	/** Whether the picks just made reached `max`; read straight off the ids, ahead of `full`. */
	const atCap = () => multiple && max !== null && selectedIds.length >= max;

	function choose(person: SelectablePerson) {
		selectedIds = multiple ? [...selectedIds, person.id] : [person.id];
		onPick?.(person);
		// At the cap the search closes; a kept search would stand in it, greyed out, saying nothing.
		query = atCap() ? '' : queryAfterPick(query, multiple && keepSearch);
		highlighted = 0;
		// A kept search stays listed; otherwise open only where it covers nothing below the field.
		open = multiple && (keepSearch || placement.side === 'above');
		if (!multiple) input?.blur();
	}

	/** Everyone the search lists, at once — a whole family found by one surname. */
	function chooseAll() {
		const everyone = matches;
		selectedIds = [...selectedIds, ...everyone.map((p) => p.id)];
		for (const person of everyone) onPick?.(person);
		query = atCap() ? '' : queryAfterPick(query, keepSearch);
		highlighted = 0;
		input?.focus();
	}

	function remove(pid: string) {
		if (selectedIds.length <= min) return;
		selectedIds = selectedIds.filter((id) => id !== pid);
	}

	function startCreate() {
		creating = true;
		open = true;
	}

	function cancelCreate() {
		creating = false;
		input?.focus();
	}

	function created(person: SelectablePerson) {
		addedHere = [...addedHere, person];
		creating = false;
		onCreate?.(person);
		choose(person);
		// The name typed was this person's; kept, it would offer creating them a second time.
		query = '';
		open = false;
		removals.notify(t('components.personSearch.created', { name: person.displayName }));
	}

	// Survives focus coming straight back, as when cancelling the create panel.
	function closeIfFocusLeft() {
		if (creating) return;
		if (root?.contains(document.activeElement)) return;
		open = false;
	}

	function onKeydown(event: KeyboardEvent) {
		if (event.key === 'Backspace' && query === '' && multiple && selectedIds.length > 0) {
			remove(selectedIds[selectedIds.length - 1]);
			return;
		}
		if (!open || optionCount === 0) return;
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			highlighted = (highlighted + 1) % optionCount;
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			highlighted = (highlighted - 1 + optionCount) % optionCount;
		} else if (event.key === 'Enter') {
			event.preventDefault();
			if (showCreate && highlighted === createIndex) startCreate();
			else choose(matches[highlighted]);
		} else if (event.key === 'Escape') {
			// Consumed so the section's Escape does not throw away the half-filled form (docs/dev/05 §5.7).
			event.preventDefault();
			open = false;
		}
	}

	const singlePicked = $derived(!multiple ? chosen[0] : undefined);
	/** The row the arrow keys are on, as the field announces it (`aria-activedescendant`). */
	const activeOption = $derived.by(() => {
		if (!open || creating) return undefined;
		if (showCreate && highlighted === createIndex) return createOptionId;
		return highlighted < matches.length ? optionId(highlighted) : undefined;
	});
	const panelClass = $derived(
		`absolute left-0 z-10 w-full overflow-y-auto ${placement.side === 'above' ? 'bottom-full mb-1' : 'top-full mt-1'} ` +
			'min-w-[16rem] rounded-app border border-border bg-card shadow-pop'
	);
	const panelStyle = $derived(`max-height: ${placement.maxHeight}px`);
</script>

<div class="relative" bind:this={root}>
	{#each selectedIds as pid (pid)}
		<input type="hidden" {name} value={pid} />
	{/each}

	<div class="{FIELD_FRAME} flex flex-wrap items-center gap-1.5 bg-bg px-2 py-1.5 {className}">
		{#if multiple}
			{#each chosen as person (person.id)}
				{@const marked = markedIds.includes(person.id)}
				<span
					class="inline-flex items-center gap-1 rounded-full py-0.5 pr-1 pl-2 text-sm text-fg {marked
						? 'chip-marked'
						: 'bg-bg-sunken'}"
					data-marked={marked || undefined}
					data-testid="person-search-chip"
				>
					<Avatar
						id={person.id}
						name={person.displayName}
						avatarPhotoId={person.avatarPhotoId}
						size={16}
					/>
					<span class={marked ? 'line-through decoration-danger' : ''}>{person.displayName}</span>
					{#if marked && markedLabel}<span class="sr-only">({markedLabel})</span>{/if}
					<!-- 24px square (WCAG 2.5.8); the negative margin keeps the chip its own height. -->
					{#if selectedIds.length > min}
						<button
							type="button"
							onclick={() => remove(person.id)}
							aria-label={t('components.personSearch.remove', { name: person.displayName })}
							class="-my-1 grid size-6 place-items-center rounded-full text-fg-muted hover:bg-bg hover:text-fg"
						>
							<Icon name="remove" size={12} />
						</button>
					{:else}
						<span class="w-1"></span>
					{/if}
				</span>
			{/each}
		{/if}

		<div class="flex min-w-[8rem] flex-1 items-center gap-1.5">
			<Icon name="search" size={14} class="shrink-0 text-fg-subtle" />
			<input
				bind:this={input}
				{id}
				type="text"
				role="combobox"
				aria-expanded={open && !creating}
				aria-controls={listboxId}
				aria-activedescendant={activeOption}
				aria-autocomplete="list"
				aria-describedby={describedBy}
				aria-invalid={invalid || undefined}
				autocomplete="off"
				disabled={full}
				required={stillNeedsAPick(required, selectedIds.length)}
				value={query || singlePicked?.displayName || ''}
				placeholder={singlePicked
					? ''
					: full
						? (fullPlaceholder ?? '')
						: (placeholder ?? t('components.personSearch.placeholder'))}
				oninput={(e) => {
					query = e.currentTarget.value;
					open = true;
					highlighted = 0;
					if (!multiple) selectedIds = [];
				}}
				onfocus={() => (open = !full && !invalid)}
				onclick={() => (open = !full)}
				onkeydown={onKeydown}
				onblur={() => setTimeout(closeIfFocusLeft, BLUR_CLOSE_MS)}
				class="min-w-0 flex-1 bg-transparent text-sm text-fg outline-none disabled:placeholder:text-fg-subtle disabled:placeholder:italic"
			/>
		</div>
	</div>

	{#if open && creating}
		<div class={panelClass} style={panelStyle} data-testid="person-search-create">
			<PersonQuickAdd
				typed={query}
				{suggestedDescription}
				oncreated={created}
				oncancel={cancelCreate}
			/>
		</div>
	{:else if open && !full}
		<div
			class={panelClass}
			style={panelStyle}
			data-testid="person-search-panel"
			data-side={placement.side}
		>
			<PersonSearchOptions
				{listboxId}
				{optionId}
				{createOptionId}
				{matches}
				{query}
				{namesakes}
				bind:highlighted
				{showCreate}
				{offerAll}
				onchoose={choose}
				onchooseall={chooseAll}
				onstartcreate={startCreate}
			/>
		</div>
	{/if}
</div>

<style>
	/* A refused person (docs/dev/02 §2.4): tinted and outlined in the danger colour, never removed. */
	.chip-marked {
		background: color-mix(in srgb, var(--danger) 12%, var(--card));
		outline: 1px solid color-mix(in srgb, var(--danger) 55%, transparent);
	}
</style>
