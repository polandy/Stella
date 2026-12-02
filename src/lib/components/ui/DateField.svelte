<script lang="ts">
	import { FIELD } from '#lib/components/ui/field.js';
	import { untrack } from 'svelte';
	import {
		birthYearFromAge,
		dateProblem,
		estimateFromAge,
		isoToParts,
		monthNames,
		partsToIso,
		segmentOrder,
		weekdayDate,
		type DateParts
	} from '#lib/dates/field.js';
	import { estimatedAge } from '#lib/dates/partial-date.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';

	// A date field in the app's language, not the browser's (docs/dev/05 §5.7); with `name` it posts one hidden ISO field, else bind `value`.

	interface Props {
		/** The form field the ISO value is posted under; omit it when binding `value` instead. */
		name?: string;
		/** The stored value, `YYYY-MM-DD` or a year-less `--MM-DD`. Bindable. */
		value?: string;
		/** Names the group for a screen reader; each segment is labelled on its own besides. */
		label: string;
		/** Let the year be left blank, for a birthday whose year nobody remembers (docs/dev/03). */
		allowYearUnknown?: boolean;
		/** The latest day allowed, as an ISO day — for a date that cannot be in the future. */
		max?: string;
		/** Today as an ISO day: given, the field also takes an age and works the year out from it. */
		ageOn?: string;
		/** The age the field starts with, e.g. the one a kept estimate stands for. */
		initialAge?: string;
		/** The birth year an age alone stands for, or empty (docs/dev/02 §2.13.1); posted under `estimateName` when given. */
		estimate?: string;
		estimateName?: string;
		required?: boolean;
		id?: string;
		/** Spread across the given width, the month taking the rest so it never shrinks to "Month…". */
		stretch?: boolean;
		class?: string;
	}
	let {
		name,
		value = $bindable(''),
		label,
		allowYearUnknown = false,
		max,
		ageOn,
		initialAge = '',
		estimate = $bindable(''),
		estimateName,
		required = false,
		id,
		stretch = false,
		class: className = ''
	}: Props = $props();

	const i18n = useI18n();

	// Seeded once: a later `value` must not overwrite half-entered segments.
	let parts = $state<DateParts>(untrack(() => isoToParts(value)));
	let dayInput: HTMLInputElement | undefined = $state();
	// The age as typed; while it holds anything, the year is the one it works out to.
	let age = $state(untrack(() => initialAge));

	const months = $derived(monthNames(i18n.intlLocale));
	const order = $derived(segmentOrder(i18n.intlLocale));
	const problem = $derived(
		dateProblem(parts, { allowYearUnknown, max, age: ageOn === undefined ? '' : age })
	);
	// Nothing is posted while faulted: `partsToIso` would hand a year-requiring form a `--MM-DD`.
	const iso = $derived(problem === null ? partsToIso(parts) : '');
	const segmentsEmpty = $derived(
		parts.day.trim() === '' && parts.month.trim() === '' && parts.year.trim() === ''
	);
	// An age with every segment empty is an estimate rather than a date.
	const estimateYear = $derived(
		ageOn !== undefined && segmentsEmpty ? estimateFromAge(age, ageOn) : ''
	);
	const estimateAge = $derived(
		estimateYear === '' || ageOn === undefined ? null : estimatedAge(estimateYear, ageOn)
	);
	// The segments are not asked for once an age alone answers the question.
	const segmentRequired = $derived(required && estimateYear === '');
	const problemText = $derived(problem === null ? null : i18n.t(`components.dateField.${problem}`));
	const weekday = $derived(weekdayDate(iso, i18n.intlLocale));

	// The verdict hangs on the first segment so the form refuses to submit an impossible day instead of posting a blank.
	$effect(() => {
		dayInput?.setCustomValidity(problemText ?? '');
	});

	// In the same step, not an effect: an effect lags a tick and re-enters when the caller normalises `value`.
	function setPart(part: keyof DateParts, next: string) {
		parts[part] = next;
		if (part === 'year') age = '';
		else if (ageOn !== undefined && age !== '') parts.year = birthYearFromAge(parts, age, ageOn);
		value = iso;
		estimate = estimateYear;
	}

	function setAge(next: string) {
		age = next;
		parts.year = ageOn === undefined ? parts.year : birthYearFromAge(parts, next, ageOn);
		value = iso;
		estimate = estimateYear;
	}
</script>

<fieldset class="min-w-0 {className}">
	<legend class="sr-only">{label}</legend>
	{#if name}<input type="hidden" {name} value={iso} />{/if}
	{#if estimateName}<input type="hidden" name={estimateName} value={estimateYear} />{/if}

	<!-- Wraps: in a narrow container the month must keep its name, not collapse to its arrow. -->
	<div class="flex flex-wrap items-end gap-1.5">
		{#each order as segment (segment)}
			{#if segment === 'month'}
				<select
					bind:value={() => parts.month, (v) => setPart('month', v)}
					aria-label={i18n.t('components.dateField.month')}
					required={segmentRequired}
					class="{FIELD} min-w-0 px-2 py-2 text-sm"
					class:stretch
				>
					<option value="">{i18n.t('components.dateField.monthEmpty')}</option>
					{#each months as monthName, index (monthName)}
						<option value={String(index + 1)}>{monthName}</option>
					{/each}
				</select>
			{:else if segment === 'day'}
				<input
					bind:this={dayInput}
					bind:value={() => parts.day, (v) => setPart('day', v)}
					{id}
					type="text"
					inputmode="numeric"
					maxlength="2"
					autocomplete="off"
					required={segmentRequired}
					aria-label={i18n.t('components.dateField.day')}
					placeholder={i18n.t('components.dateField.dayPlaceholder')}
					class="{FIELD} w-12 px-2 py-2 text-sm"
				/>
			{:else}
				<input
					bind:value={() => parts.year, (v) => setPart('year', v)}
					type="text"
					inputmode="numeric"
					maxlength="4"
					autocomplete="off"
					required={segmentRequired && !allowYearUnknown}
					aria-label={i18n.t('components.dateField.year')}
					placeholder={i18n.t('components.dateField.yearPlaceholder')}
					class="{FIELD} w-16 px-2 py-2 text-sm"
				/>
			{/if}
		{/each}
		{#if ageOn !== undefined}
			<span class="pb-2 text-sm text-fg-subtle" aria-hidden="true">
				{i18n.t('components.dateField.or')}
			</span>
			<input
				bind:value={() => age, setAge}
				type="text"
				inputmode="numeric"
				maxlength="3"
				autocomplete="off"
				aria-label={i18n.t('components.dateField.age')}
				placeholder={i18n.t('components.dateField.agePlaceholder')}
				class="{FIELD} w-16 px-2 py-2 text-sm"
			/>
		{/if}
	</div>

	{#if weekday}
		<p class="mt-1 text-xs text-fg-muted" data-testid="date-weekday">{weekday}</p>
	{/if}
	{#if estimateAge !== null}
		<p class="mt-1 text-xs text-fg-muted" data-testid="date-estimate">
			{i18n.t('components.dateField.estimate', {
				age: i18n.t('contact.facts.estimatedAge', { age: estimateAge }),
				year: estimateYear
			})}
		</p>
	{:else if allowYearUnknown}
		<p class="mt-1 text-xs text-fg-subtle">{i18n.t('components.dateField.yearOptional')}</p>
	{/if}
	{#if problemText}
		<p class="mt-1 text-xs text-danger" role="alert">{problemText}</p>
	{/if}
</fieldset>

<style>
	/* A basis, not a width, so it wraps to its own line where a month's name stops fitting. */
	.stretch {
		flex: 1 1 9rem;
	}
</style>
