<script lang="ts">
	import CaretList from '#lib/components/ui/CaretList.svelte';
	import MentionListbox from '#lib/components/ui/MentionListbox.svelte';
	import TagListbox from '#lib/components/ui/TagListbox.svelte';
	import TagsLine from '#lib/components/ui/TagsLine.svelte';
	import type { KnownTag } from '#lib/hashtags/picker.js';
	import { TagPicker } from '#lib/hashtags/tag-picker.svelte.js';
	import WhichNamesake from '#lib/components/ui/WhichNamesake.svelte';
	import { allowedForAudience, type MentionablePerson } from '#lib/mentions/audience.js';
	import {
		activeHandle,
		handleFor,
		insertHandle,
		suggest,
		type ActiveHandle
	} from '#lib/mentions/picker.js';
	import { shiftPicks, toEditable, toStored, type MentionPick } from '#lib/mentions/picks.js';
	import { unclearHandles, type UnclearHandle } from '#lib/mentions/unclear.js';
	import { usePeopleContext } from '#lib/people/context.svelte.js';
	import { tellApart } from '#lib/people/namesakes.js';
	import { onMount, tick } from 'svelte';
	import { BLUR_CLOSE_MS } from '#lib/components/ui/blur-close.js';
	import { browserPage } from '#lib/components/ui/caret-page.svelte.js';
	import { fitToText, keepCaretClear, signToType } from '#lib/components/ui/caret.js';

	// Offers people on `@` and, given `tags`, tags on `#` (docs/dev/02 §2.20.1, §2.20.2); it cannot create a person; a pick is stored as an id token so namesakes stay apart; without script the typed text posts; it grows with its text (docs/dev/05 §5.7).

	interface Props {
		/** Everyone the author may see; the picker narrows to the audience below. */
		candidates: MentionablePerson[];
		/** Audience of the text being written: a shared one may only name shared people. */
		visibility?: 'shared' | 'private';
		name: string;
		/** The text as stored, with picked people as id tokens. */
		value?: string;
		/** Names for people a stored text mentions who are not offered in the list, by id. */
		names?: Record<string, string>;
		rows?: number;
		required?: boolean;
		/** Takes no typing, and no pick from a list either. */
		readonly?: boolean;
		placeholder?: string;
		label: string;
		class?: string;
		/** Set while a typed handle could be several people; the form keeps saving off meanwhile. */
		unclear?: boolean;
		/** The tags the viewer can see, for the `#` list; without them `#` is only text. */
		tags?: readonly KnownTag[];
		/** With `tags`: the line under the field while the text has none. */
		hint?: string | undefined;
		/** Bindable: the typed handles that could be several people, for a form that asks in a place of its own. */
		questions?: UnclearHandle<MentionablePerson>[];
		/** Off where the form shows `questions` itself. */
		asksBelow?: boolean;
		/** What sticks over the foot of the form: the line being written is kept clear of it. */
		bar?: HTMLElement | undefined;
	}
	let {
		candidates,
		visibility = 'shared',
		name,
		value = $bindable(''),
		names = {},
		rows = 3,
		required = false,
		readonly = false,
		placeholder,
		label,
		class: className = '',
		unclear = $bindable(false),
		tags,
		hint,
		questions = $bindable([]),
		asksBelow = true,
		bar
	}: Props = $props();

	const uid = $props.id();
	const listboxId = `${uid}-people`;
	const optionId = (i: number) => `${uid}-person-${i}`;
	const tagListId = `${uid}-tags`;
	const tagOptionId = (i: number) => `${uid}-tag-${i}`;
	const tagPicker = new TagPicker(() => tags ?? []);

	let textarea: HTMLTextAreaElement | undefined = $state();
	let active = $state<ActiveHandle | null>(null);
	let selected = $state(0);

	function handleOf(id: string): string | null {
		const person = candidates.find((c) => c.id === id);
		if (person) return handleFor(person);
		return names[id] ? handleFor({ id, displayName: names[id] }) : null;
	}

	// Worked out here as well as in the effect, so a server-rendered field already shows its text.
	// svelte-ignore state_referenced_locally -- the effect below follows later changes
	const initial = toEditable(value, handleOf);
	let text = $state(initial.text);
	let picks: MentionPick[] = initial.picks;
	// The stored form last handed out, so a `value` set from outside is told apart.
	// svelte-ignore state_referenced_locally -- see above
	let handedOut: string | null = value;

	$effect.pre(() => {
		if (value === handedOut) return;
		const editable = toEditable(value, handleOf);
		text = editable.text;
		picks = editable.picks;
		handedOut = value;
	});

	/** Take the field's new text, carrying the picks across the change. */
	function changeText(next: string, picked?: MentionPick) {
		picks = shiftPicks(text, next, picks);
		if (picked) picks = [...picks, picked];
		text = next;
		handedOut = toStored(text, picks);
		value = handedOut;
		// In the same step as the text, so a save sent right after a keystroke is judged on it.
		unclear = unclearNow.length > 0;
	}

	const audience = $derived(allowedForAudience(candidates, visibility));
	const people = $derived(active ? suggest(active.query, audience).people : []);
	// The second line counts everyone the list could offer, not only what the query left.
	const peopleContext = usePeopleContext();
	const namesakes = $derived(tellApart(audience, peopleContext()));
	// Asked the way the server would refuse it, before saving is offered (docs/dev/02 §2.2.3).
	const unclearNow = $derived(unclearHandles(value, audience, peopleContext()));
	// Outside changes are followed before the next paint, never a frame late.
	$effect.pre(() => {
		unclear = unclearNow.length > 0;
		questions = unclearNow;
	});

	// Asked again on keyup, except Up and Down while open, which moved the highlight on keydown.
	function onKeyup(event: KeyboardEvent) {
		if (!event.key.startsWith('Arrow')) return;
		const listOpen = (active && people.length > 0) || tagPicker.open;
		if ((event.key === 'ArrowUp' || event.key === 'ArrowDown') && listOpen) return;
		refreshPicker();
		showCaret();
	}

	const showCaret = () => textarea && keepCaretClear(textarea, bar, browserPage);

	/** The cursor in the field, after its text. */
	export function focusEnd(): void {
		if (!textarea) return;
		textarea.focus({ preventScroll: true });
		textarea.setSelectionRange(text.length, text.length);
		showCaret();
	}

	/** The cursor back where it was, after the form around the field was laid out anew. */
	export function resume(): void {
		if (!textarea) return;
		closeLists();
		fitToText(textarea, browserPage);
		textarea.focus({ preventScroll: true });
		showCaret();
	}

	/** Scrolls the line being written into view, where the cursor is in the field. */
	export function keepInView(): void {
		if (document.activeElement === textarea) showCaret();
	}

	/** Types `@` or `#` at the cursor, which opens its list. */
	export function typeSign(sign: '@' | '#'): void {
		if (!textarea) return;
		textarea.focus({ preventScroll: true });
		const at = textarea.selectionEnd;
		textarea.setSelectionRange(at, at);
		const typed = signToType(text, at, sign);
		// The one way to type that the field's own undo knows.
		if (typed) document.execCommand('insertText', false, typed);
		else refreshPicker();
	}

	// Again when the field's width changes, which wraps the text anew.
	let width = $state(0);
	$effect(() => {
		void [text, width];
		if (textarea) fitToText(textarea, browserPage);
	});

	$effect.pre(() => {
		if (readonly) closeLists();
	});

	function closeLists() {
		active = null;
		tagPicker.close();
	}

	function refreshPicker() {
		if (!textarea || readonly) return;
		active = activeHandle(text, textarea.selectionStart);
		selected = 0;
		if (tags) tagPicker.follow(text, textarea.selectionStart);
	}

	function onInput(event: Event) {
		changeText((event.currentTarget as HTMLTextAreaElement).value);
		refreshPicker();
		// Once the field has grown.
		void tick().then(showCaret);
	}

	async function choose(index: number) {
		const person = people[index];
		if (!person || !active || !textarea) return;
		const handle = handleFor(person);
		const r = insertHandle(text, active, textarea.selectionStart, handle);
		changeText(r.text, { start: active.start, end: active.start + handle.length, id: person.id });
		active = null;
		await tick();
		textarea.focus();
		textarea.setSelectionRange(r.caret, r.caret);
	}

	async function chooseTag(index: number) {
		if (!textarea) return;
		const r = tagPicker.choose(text, textarea.selectionStart, index);
		if (!r) return;
		changeText(r.text);
		await tick();
		textarea.focus();
		textarea.setSelectionRange(r.caret, r.caret);
	}

	// A posted form carries the stored form, whether a plain post, `enhance` or `new FormData(form)`.
	onMount(() => {
		const form = textarea?.form;
		if (!form) return;
		const carryStored = (event: FormDataEvent) => event.formData.set(name, value);
		form.addEventListener('formdata', carryStored);
		return () => form.removeEventListener('formdata', carryStored);
	});

	// Survives focus coming straight back, as in PersonSearchSelect, so a stale blur timer does not shut the list.
	function closeIfFocusLeft() {
		if (document.activeElement !== textarea) closeLists();
	}

	function onKeydown(event: KeyboardEvent) {
		if (tagPicker.key(event, (i) => void chooseTag(i))) return;
		if (!active || people.length === 0) return;
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			selected = (selected + 1) % people.length;
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			selected = (selected - 1 + people.length) % people.length;
		} else if (event.key === 'Enter' || event.key === 'Tab') {
			event.preventDefault();
			void choose(selected);
		} else if (event.key === 'Escape') {
			// Escape closes the suggestion list, not the form it sits in (docs/dev/05 §5.7).
			event.preventDefault();
			active = null;
		}
	}
</script>

<div class="relative">
	<textarea
		bind:this={textarea}
		bind:clientWidth={width}
		value={text}
		{name}
		{rows}
		{required}
		{readonly}
		{placeholder}
		aria-label={label}
		aria-autocomplete="list"
		aria-controls={tagPicker.open ? tagListId : listboxId}
		aria-activedescendant={tagPicker.open
			? tagOptionId(tagPicker.highlighted)
			: active && people[selected]
				? optionId(selected)
				: undefined}
		onkeydown={onKeydown}
		oninput={onInput}
		onclick={refreshPicker}
		onkeyup={onKeyup}
		onblur={() => setTimeout(closeIfFocusLeft, BLUR_CLOSE_MS)}
		class="block resize-none overflow-hidden {className}"></textarea>

	{#if textarea && active && people.length > 0}
		<CaretList field={textarea} start={active.start} query={active.query}>
			{#snippet children({ place, maxHeight })}
				<MentionListbox
					id={listboxId}
					{people}
					highlighted={selected}
					{optionId}
					{namesakes}
					onchoose={(i) => void choose(i)}
					onhighlight={(i) => (selected = i)}
					class={place}
					{maxHeight}
				/>
			{/snippet}
		</CaretList>
	{:else if textarea && tagPicker.open && tagPicker.active}
		<CaretList field={textarea} start={tagPicker.active.start} query={tagPicker.active.query}>
			{#snippet children({ place, maxHeight })}
				<TagListbox
					id={tagListId}
					rows={tagPicker.rows}
					highlighted={tagPicker.highlighted}
					optionId={tagOptionId}
					onchoose={(i) => void chooseTag(i)}
					onhighlight={(i) => (tagPicker.highlighted = i)}
					class={place}
					{maxHeight}
				/>
			{/snippet}
		</CaretList>
	{/if}
	{#if tags}
		<div class="mt-1.5"><TagsLine body={value} known={tags} {hint} /></div>
	{/if}
	{#if asksBelow && unclearNow.length}
		<div class="mt-2"><WhichNamesake unclear={unclearNow} /></div>
	{/if}
</div>
