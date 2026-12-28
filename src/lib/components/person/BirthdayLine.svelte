<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import FormError from '#lib/components/ui/FormError.svelte';
	import RemoveButton from '#lib/components/ui/RemoveButton.svelte';
	import {
		birthdayChoice,
		birthdayFormStart,
		type BirthdayEntry
	} from '#lib/dates/birthday-choice.js';
	import { dayLabel } from '#lib/dates/labels.js';
	import { enhance } from '#lib/forms/enhance.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { birthdayFact } from '#lib/people/identity-card.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { removalKey } from '#lib/undo/keys.js';
	import { savedEnhance } from '#lib/undo/saved.js';
	import { tick } from 'svelte';
	import { INPUT } from '../ui/inputs';
	import type { PersonForm, PersonPageData } from './types';

	// The birthday's fixed line among the dates (docs/dev/02 §2.13.2): read, changed, hidden from Home and removed in place.
	let { data, form, today }: { data: PersonPageData; form: PersonForm; today: string } = $props();

	const i18n = useI18n();
	const t = i18n.t;
	const c = $derived(data.contact);
	const removals = useRemovals();

	/** The profile's birthday on its way out; day, estimate and switch go with it (docs/dev/02 §2.13.2). */
	const BIRTHDAY_KEY = 'birthday';
	const leaving = $derived(removals.isPending(removalKey('date', BIRTHDAY_KEY)));
	const held = $derived({
		birthday: leaving ? null : data.birthday,
		estimatedBirthYear: leaving ? null : data.estimatedBirthYear,
		isDeceased: c.isDeceased
	});
	const fact = $derived(birthdayFact(held, today));
	const has = $derived(fact !== null);

	let editing = $state(false);
	let entry = $state<BirthdayEntry>({ day: '', month: '', year: '', age: '', guessed: false });
	let dayInput = $state<HTMLInputElement>();
	const error = $derived(form && 'birthdayError' in form ? form.birthdayError : null);
	const open = $derived(editing || Boolean(error));

	const choice = $derived(birthdayChoice(entry, today));
	// An age with no day is an estimate whatever the box says; it stands ticked and fixed.
	const aloneEstimate = $derived(choice.kind === 'estimate');
	const guessApplies = $derived(choice.canGuess || aloneEstimate);

	async function edit() {
		entry = birthdayFormStart(
			{ birthday: data.birthday, estimate: data.estimatedBirthYear },
			today
		);
		editing = true;
		await tick();
		dayInput?.focus();
	}

	const saved = savedEnhance(removals, t('components.saved'), () => (editing = false));
	const switched = $derived(
		savedEnhance(removals, data.birthdayMuted ? t('dates.unmuted') : t('dates.hidden'))
	);

	/** The line under the fields, saying what saving would keep. */
	const say = $derived.by(() => {
		if (choice.kind === 'none') return t('dates.birthday.yearBlank');
		return summary(choice.date, choice.estimate, today);
	});

	function summary(date: string | null, estimate: string | null, now: string): string {
		const read = birthdayFact(
			{ birthday: date, estimatedBirthYear: estimate, isDeceased: false },
			now
		);
		if (read === null) return '';
		if (read.kind === 'estimate') {
			return t('dates.birthday.aboutAround', {
				age: t('contact.facts.estimatedAge', { age: read.age ?? 0 }),
				year: read.year
			});
		}
		const day = dayLabel(i18n, read.date);
		const years =
			read.age !== null
				? t('contact.facts.age', { age: read.age })
				: read.estimatedAge !== null
					? t('contact.facts.estimatedAge', { age: read.estimatedAge })
					: null;
		return years === null ? day : `${day} · ${years}`;
	}
</script>

<div data-testid="profile-birthday" class="flex flex-col">
	{#if open}
		<form
			method="POST"
			action="?/setBirthday"
			use:enhance={saved}
			class="flex flex-col gap-2"
			data-testid="birthday-form"
		>
			<span class="text-xs font-medium text-fg-muted">{t('contact.facts.birthday')}</span>
			<input type="hidden" name="date" value={choice.date ?? ''} />
			<input type="hidden" name="estimate" value={choice.estimate ?? ''} />
			<div class="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.4fr)] gap-2">
				<label class="flex flex-col text-xs text-fg-subtle">
					{t('components.dateField.day')}
					<input
						bind:this={dayInput}
						bind:value={entry.day}
						inputmode="numeric"
						maxlength="2"
						autocomplete="off"
						class="mt-0.5 w-full min-w-0 text-base {INPUT}"
					/>
				</label>
				<label class="flex flex-col text-xs text-fg-subtle">
					{t('components.dateField.month')}
					<input
						bind:value={entry.month}
						inputmode="numeric"
						maxlength="2"
						autocomplete="off"
						class="mt-0.5 w-full min-w-0 text-base {INPUT}"
					/>
				</label>
				<label class="flex flex-col text-xs text-fg-subtle">
					{t('dates.birthday.yearIfKnown')}
					<input
						bind:value={entry.year}
						inputmode="numeric"
						maxlength="4"
						autocomplete="off"
						class="mt-0.5 w-full min-w-0 text-base {INPUT}"
					/>
				</label>
			</div>
			<div class="grid grid-cols-[6rem_minmax(0,1fr)] items-end gap-3">
				<label class="flex flex-col text-xs text-fg-subtle">
					{t('dates.birthday.orAge')}
					<input
						bind:value={entry.age}
						inputmode="numeric"
						maxlength="3"
						autocomplete="off"
						class="mt-0.5 w-full min-w-0 text-base {INPUT}"
					/>
				</label>
				<p class="flex min-h-11 items-center text-sm text-fg-muted" aria-live="polite">{say}</p>
			</div>
			<label
				class="flex min-h-11 items-center gap-3 text-sm text-fg-muted"
				class:opacity-60={!guessApplies}
			>
				<input
					type="checkbox"
					class="size-5 shrink-0"
					disabled={!guessApplies}
					checked={aloneEstimate || entry.guessed}
					onchange={(event) => (entry.guessed = event.currentTarget.checked)}
				/>
				{t('dates.birthday.guessed')}
			</label>
			<FormError message={error} variant="inline" />
			<div class="flex flex-wrap justify-end gap-2">
				<Button variant="ghost" size="sm" type="button" onclick={() => (editing = false)}>
					{t('common.cancel')}
				</Button>
				<Button variant="primary" size="sm" disabled={choice.kind === 'none'}>
					{t('common.save')}
				</Button>
			</div>
		</form>
	{:else}
		<div
			class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 text-sm sm:grid-cols-[6rem_minmax(0,1fr)_auto]"
		>
			<span class="col-start-1 text-xs text-fg-subtle sm:text-sm">
				{t('contact.facts.birthday')}
			</span>
			<span class="col-start-1 text-fg sm:col-start-2" data-testid="birthday-value">
				{#if fact === null}
					<span class="text-fg-subtle">{t('dates.birthday.none')}</span>
				{:else if fact.kind === 'estimate'}
					{t('dates.birthday.aboutAround', {
						age: t('contact.facts.estimatedAge', { age: fact.age ?? 0 }),
						year: fact.year
					})}
				{:else}
					<span class="whitespace-nowrap">{dayLabel(i18n, fact.date)}</span>
					{#if fact.age !== null}
						<span class="whitespace-nowrap text-fg-subtle">
							· {t('contact.facts.age', { age: fact.age })}
						</span>
					{:else if fact.estimatedAge !== null}
						<span class="whitespace-nowrap text-fg-subtle">
							· {t('contact.facts.estimatedAge', { age: fact.estimatedAge })}
						</span>
					{/if}
				{/if}
			</span>
			<span
				class="col-start-2 row-span-2 row-start-1 flex items-center sm:col-start-3 sm:row-span-1"
			>
				{#if has}
					<Button
						variant="ghost"
						size="sm"
						icon="rename"
						type="button"
						label={t('dates.birthday.change')}
						title={t('dates.birthday.change')}
						onclick={edit}
					/>
					<RemoveButton
						kind="date"
						id={BIRTHDAY_KEY}
						action="?/removeBirthday"
						fields={{}}
						label={t('contact.removeDate', { what: t('contact.facts.birthday') })}
						removed={t('dates.birthday.removed')}
					/>
				{:else}
					<Button variant="ghost" size="sm" type="button" onclick={edit}>
						{t('dates.birthday.enter')}
					</Button>
				{/if}
			</span>
		</div>
		{#if data.birthday}
			<form
				method="POST"
				action={data.birthdayMuted ? '?/unmuteDate' : '?/muteDate'}
				use:enhance={switched}
				class="contents"
			>
				<input type="hidden" name="contactId" value={c.id} />
				<label
					class="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm text-fg-muted"
				>
					<span>{t('dates.birthday.showOnHome')}</span>
					<input
						type="checkbox"
						class="size-5 shrink-0"
						checked={!data.birthdayMuted}
						onchange={(event) => event.currentTarget.form?.requestSubmit()}
					/>
				</label>
			</form>
		{/if}
	{/if}
</div>
