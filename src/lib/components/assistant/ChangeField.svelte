<script lang="ts">
	import DateField from '#lib/components/ui/DateField.svelte';
	import { FIELD } from '#lib/components/ui/field.js';
	import Icon from '#lib/components/ui/Icon.svelte';
	import type { PreviewField } from '#lib/assistant/preview.js';
	import { dateKindKey, giverWords } from '#lib/assistant/records.js';
	import { distanceOf, fullDay } from '#lib/assistant/when.js';
	import { dayLabel } from '#lib/dates/labels.js';
	import type { PersonOption } from '#lib/assistant/person-change.js';
	import { DECEASED } from '#lib/assistant/person-facts.js';
	import { GIFT_OCCASION_PRESETS, type GiftOccasionPreset } from '#lib/gifts/gifts.js';
	import { occasionLabel } from '#lib/gifts/labels.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { hasMessage } from '#lib/i18n/translate.js';
	import type { Distinction } from '#lib/people/namesakes.js';
	import type { ComposerCandidate } from '#lib/stream/composer-state.js';
	import { monthLabel } from '#lib/when/labels.js';
	import { tick } from 'svelte';
	import PersonPick from './PersonPick.svelte';
	import RecordPick from './RecordPick.svelte';

	// One *before → after* of a row, edited where it stands (docs/dev/02 §2.28.1): Enter or Keep closes, Escape restores.

	interface Props {
		field: PreviewField;
		names: Readonly<Record<string, string>>;
		context: Readonly<Record<string, Distinction>>;
		candidates: readonly ComposerCandidate[];
		disabled: boolean;
		/** Called as an editor opens; what it returns puts the field back. */
		onopen: (field: 'edits' | 'days') => () => void;
		ontext: (text: string) => void;
		onday: (day: string) => void;
		onoccasion: (occasion: GiftOccasionPreset | null) => void;
		/** One of the field's own options. */
		onchoice: (value: string) => void;
		onperson: (key: string, id: string) => void;
		onnone: (key: string) => void;
	}
	let {
		field,
		names,
		context,
		candidates,
		disabled,
		onopen,
		ontext,
		onday,
		onoccasion,
		onchoice,
		onperson,
		onnone
	}: Props = $props();

	const i18n = useI18n();
	const t = i18n.t;
	const uid = $props.id();
	let editing = $state(false);
	/** What Escape does to the value. */
	let restoreValue: (() => void) | undefined;
	let trigger: HTMLButtonElement | undefined = $state();
	const nameOf = (id: string) => names[id] ?? candidates.find((c) => c.id === id)?.displayName;
	const label = $derived.by(() => {
		const { name, page = '' } = field;
		if (name !== 'atPerson' && name !== 'atOther') return t(`assistant.field.${name}`);
		const owner = candidates.find((c) => c.id === page)?.firstName ?? nameOf(page);
		return t('assistant.field.onPage', { name: owner ?? '' });
	});
	/** Of a link: whom this page's line is about. */
	const about = $derived(field.about && nameOf(field.about));
	const edit = $derived(field.edit);
	/** A given gift's day keeps its distance and year chips on show. */
	const told = $derived(edit?.type === 'day' && edit.today !== null ? edit : null);

	const FULL_DAY = /^\d{4}-\d{2}-\d{2}$/;
	const YEARLESS_DAY = /^--\d{2}-\d{2}$/;
	const MONTH = /^\d{4}-\d{2}$/;
	const YEAR = /^\d{4}$/;

	/** What may stay empty, and how it then reads. */
	const whenEmpty = $derived(
		/^(formerName|place|value)$/.test(field.name) || (edit?.type === 'text' && edit.optional)
			? t('assistant.none')
			: edit?.type === 'day' && edit.optional
				? t('dates.died.dayNotKnown')
				: null
	);
	/** A moment's or a note's text may hold line breaks: Shift+Enter writes one. */
	const lines = $derived(edit?.type === 'text' && edit.lines === true);
	// No occasion is a choice; only an emptied text or day is missing.
	const missing = $derived(
		(edit?.type === 'text' || edit?.type === 'day') && whenEmpty === null && !field.after.trim()
	);
	/** A former name says that there was none. */
	const before = $derived(field.before ?? (field.name === 'formerName' ? '' : null));
	const options = $derived(edit?.type === 'choice' ? edit.options : undefined);

	function optionLabel({ value, label }: PersonOption): string {
		if (field.name === 'contactKind') return kindLabel(value);
		const worded =
			field.name === 'logKind' ? `interactions.kind.${value}` : `assistant.stockOccasion.${value}`;
		if (/^(logKind|stockOccasion)$/.test(field.name) && hasMessage(worded)) return t(worded);
		if (field.name === 'scope')
			return value === 'only'
				? t('assistant.scope.only', { name: label ?? '' })
				: t('assistant.scope.everyone');
		return label ?? t('assistant.addFurther');
	}

	function kindLabel(value: string): string {
		const key = `contact.fieldKind.${value}`;
		return hasMessage(key) ? t(key) : t('assistant.job');
	}

	function shown(value: string): string {
		const option = options?.find((one) => one.value === value);
		if (option) return optionLabel(option);
		if (value === '') {
			if (whenEmpty !== null) return whenEmpty;
			if (edit === null) return t('assistant.removed');
			if (options) return t('assistant.choose');
		}
		if (field.name === 'occasion')
			return value ? occasionLabel(t, value) : t('assistant.occasionNone');
		if (field.name === 'from')
			return giverWords(value, t('assistant.giver.us'), t('assistant.giver.unseen'));
		if (field.name === 'kind') return t(dateKindKey(value));
		if (field.name === 'died' && value === DECEASED) return t('dates.died.dayNotKnown');
		if (
			field.name === 'date' ||
			field.name === 'due' ||
			field.name === 'died' ||
			field.name === 'ended' ||
			field.name === 'since'
		) {
			if (FULL_DAY.test(value)) return fullDay(i18n, value);
			if (YEARLESS_DAY.test(value)) return dayLabel(i18n, value);
			if (MONTH.test(value)) return monthLabel(i18n, value);
			if (YEAR.test(value)) return t('assistant.bornIn', { year: value });
		}
		return value;
	}

	async function open() {
		// A choice changes nothing until it is made, so Escape there has nothing to put back.
		if (edit?.type === 'day') restoreValue = onopen('days');
		else if (edit?.type === 'text') restoreValue = onopen('edits');
		editing = true;
		await tick();
		document
			.getElementById(`${uid}-editor`)
			?.querySelector<HTMLElement>('textarea, input')
			?.focus();
	}

	async function close() {
		editing = false;
		await tick();
		trigger?.focus();
	}

	function restore() {
		restoreValue?.();
		void close();
	}

	// Neither key may reach the composer's form or the sheet around it.
	function onkeydown(event: KeyboardEvent) {
		if (!editing || event.isComposing) return;
		const onButton = event.target instanceof HTMLButtonElement;
		if (event.key === 'Escape') restore();
		else if (event.key === 'Enter' && !onButton && !(event.shiftKey && lines)) void close();
		else return;
		event.preventDefault();
		event.stopPropagation();
	}

	const VALUE =
		'-ml-1 inline-block min-h-6 max-w-full rounded px-1 py-0.5 text-left font-semibold pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:py-3 break-words whitespace-pre-wrap underline decoration-border-input decoration-dashed underline-offset-4 hover:bg-primary-soft disabled:hover:bg-transparent';
	const CHIP =
		'tap-target inline-flex min-h-8 items-center rounded-full border px-3 text-xs text-fg hover:bg-primary-soft disabled:opacity-60';
	const chipState = (on: boolean) =>
		on ? 'border-primary bg-primary-soft font-semibold' : 'border-border bg-card';
	const KEEP =
		'tap-target mt-2 inline-flex min-h-8 items-center rounded-app border border-border bg-card px-3 text-sm font-semibold text-fg';
</script>

{#snippet was()}
	{#if about}{`${about}: `}{/if}
	{#if before !== null}
		<span
			class="text-fg-muted {field.before === null ? '' : 'line-through'}"
			data-testid="proposal-previous"
		>
			<span class="sr-only">{`${t('assistant.was')} `}</span>{shown(before)}
		</span>
		<span aria-hidden="true" class="mx-1 text-fg-subtle">→</span>
	{/if}
{/snippet}

<dt class="pt-1 text-xs text-fg-muted">{label}</dt>
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -- it only hears the keys of what it holds -->
<dd class="min-w-0 py-1 text-sm break-words" data-field={field.name} {onkeydown}>
	{#if edit?.type === 'person'}
		{#if field.name === 'from'}{@render was()}{/if}
		<PersonPick
			choice={edit.choice}
			variant="value"
			giver={field.name === 'from'}
			{names}
			{context}
			{candidates}
			{disabled}
			exclude={edit.exclude}
			recordedOnly={edit.recordedOnly ?? false}
			onpick={(id) => onperson(edit.key, id)}
			onnone={field.name === 'from' ? () => onnone(edit.key) : undefined}
		/>
	{:else if field.records}
		<RecordPick records={field.records} picked={field.after} {label} {disabled} onpick={onchoice} />
	{:else if told}
		<p data-testid="proposal-day">
			{@render was()}<span class="font-semibold">{shown(field.after)}</span>
			<span class="text-xs text-fg-muted">· {distanceOf(i18n, told.day, told.today ?? '')}</span>
		</p>
		<div class="mt-1 flex flex-wrap items-center gap-2">
			{#if told.years.length > 0}
				<div class="flex flex-wrap gap-2" role="group" aria-label={t('assistant.year')}>
					{#each told.years as year (year)}
						<button
							type="button"
							{disabled}
							aria-pressed={year === told.day}
							onclick={() => {
								// The field keeps its own segments, so it closes rather than show the year left behind.
								editing = false;
								onday(year);
							}}
							class="{CHIP} {chipState(year === told.day)}"
						>
							{year.slice(0, 4)}
						</button>
					{/each}
				</div>
			{/if}
			<button
				bind:this={trigger}
				type="button"
				{disabled}
				aria-label={t('assistant.pickDay')}
				aria-expanded={editing}
				onclick={() => (editing ? void close() : void open())}
				class="{CHIP} border-border bg-card"
			>
				<Icon name="calendar" size={14} />
			</button>
		</div>
	{:else if edit === null}
		{@render was()}<span class="font-semibold">{shown(field.after)}</span>
	{:else if !editing || disabled}
		{@render was()}<button
			bind:this={trigger}
			type="button"
			{disabled}
			aria-label={`${label}: ${missing ? t('assistant.fillIn') : shown(field.after)}`}
			onclick={() => void open()}
			class="{VALUE} {missing ? 'text-danger' : ''}"
			data-value
		>
			{missing ? t('assistant.fillIn') : shown(field.after)}
		</button>
	{:else}
		{@render was()}
	{/if}

	{#if editing && !disabled && edit !== null && edit.type !== 'person'}
		<div id={`${uid}-editor`} class="min-w-0">
			{#if edit.type === 'text'}
				<!-- The hidden copy gives the grid cell the height of the wrapped text. -->
				<div class="grid min-w-0 text-base break-words">
					<span
						aria-hidden="true"
						class="invisible col-start-1 row-start-1 min-w-0 border border-transparent px-2 py-1 whitespace-pre-wrap"
					>
						{field.after + ' '}
					</span>
					<textarea
						rows="1"
						value={field.after}
						oninput={(event) => ontext(event.currentTarget.value)}
						enterkeyhint="done"
						aria-label={label}
						class="{FIELD} col-start-1 row-start-1 min-w-0 resize-none overflow-hidden px-2 py-1 break-words"
					></textarea>
				</div>
				{#if missing}
					<p class="text-xs text-danger">{t('assistant.fillIn')}</p>
				{/if}
				<button type="button" onclick={() => void close()} class={KEEP}>
					{t('assistant.keepValue')}
				</button>
			{:else if edit.type === 'day'}
				<DateField
					{label}
					bind:value={() => edit.day, (picked) => (picked || edit.optional) && onday(picked)}
					allowYearUnknown={edit.yearless}
					required={!edit.optional}
				/>
				<button type="button" onclick={() => void close()} class={KEEP}>
					{t('assistant.keepValue')}
				</button>
			{:else if options}
				<div class="mt-1 flex flex-wrap gap-2" role="group" aria-label={label}>
					{#each options as option (option.value)}
						<button
							type="button"
							aria-pressed={option.value === field.after}
							onclick={() => {
								onchoice(option.value);
								void close();
							}}
							class="{CHIP} max-w-full text-left break-words {chipState(
								option.value === field.after
							)}"
						>
							{optionLabel(option)}
						</button>
					{/each}
				</div>
			{:else}
				<div class="mt-1 flex flex-wrap gap-2" role="group" aria-label={label}>
					{#each [...GIFT_OCCASION_PRESETS, null] as occasion (occasion)}
						<button
							type="button"
							aria-pressed={(occasion ?? '') === field.after}
							onclick={() => {
								onoccasion(occasion);
								void close();
							}}
							class="{CHIP} {chipState((occasion ?? '') === field.after)}"
						>
							{shown(occasion ?? '')}
						</button>
					{/each}
				</div>
			{/if}
		</div>
	{/if}
</dd>
