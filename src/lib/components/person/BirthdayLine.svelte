<script lang="ts">
	import { issueCommand } from '#lib/commands/issue.svelte.js';
	import KeptChip from '#lib/components/pwa/KeptChip.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import FormError from '#lib/components/ui/FormError.svelte';
	import RemoveButton from '#lib/components/ui/RemoveButton.svelte';
	import {
		birthdayChoice,
		birthdayFormStart,
		birthdayProblem,
		birthdayToSave,
		guessedNow,
		type BirthdayEntry
	} from '#lib/dates/birthday-choice.js';
	import { dayLabel } from '#lib/dates/labels.js';
	import { enhance } from '#lib/forms/enhance.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { birthdayLineOf } from '#lib/people/birthday-line.js';
	import { birthdayFact } from '#lib/people/identity-card.js';
	import { keepable } from '#lib/pwa/keepable.js';
	import { isKept, type KeptOf } from '#lib/pwa/outbox.js';
	import { outbox } from '#lib/pwa/outbox.svelte.js';
	import { invalidateAll } from '$app/navigation';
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
	const line = $derived(
		birthdayLineOf(
			{
				birthday: data.birthday,
				estimatedBirthYear: data.estimatedBirthYear,
				muted: data.birthdayMuted,
				isDeceased: c.isDeceased,
				leaving
			},
			today
		)
	);
	const fact = $derived(line.fact);

	let entry = $state<BirthdayEntry>({ day: '', month: '', year: '', age: '', guessed: false });
	const held = $derived({ birthday: data.birthday, estimate: data.estimatedBirthYear });
	// The birthday the form was opened on, sent as `was` so a stale save is refused (docs/dev/02 §2.13.2).
	let opened = $state<{ birthday: string | null; estimate: string | null }>({
		birthday: null,
		estimate: null
	});
	// A birthday saved out of reach waits here until sent (docs/dev/02 §2.18).
	const kept = $derived(
		outbox.mine.filter(
			(item): item is KeptOf<'contact.setBirthday'> =>
				isKept(item, 'contact.setBirthday') && item.command.payload.contactId === c.id
		)
	);
	let dayInput = $state<HTMLInputElement>();
	const error = $derived(form && 'birthdayError' in form ? form.birthdayError : null);
	// A refusal opens the form; Cancel still closes it.
	let editing = $derived(Boolean(error));

	const choice = $derived(birthdayChoice(entry, today));
	const toSave = $derived(birthdayToSave(entry, opened, today));
	const nothing = $derived(toSave.date === null && toSave.estimate === null);
	$effect(() => {
		const next = guessedNow(entry, today);
		if (next !== entry.guessed) entry.guessed = next;
	});

	function restart() {
		opened = { ...held };
		entry = birthdayFormStart(opened, today);
	}

	async function edit() {
		restart();
		editing = true;
		await tick();
		dayInput?.focus();
	}

	const saved = savedEnhance(removals, t('components.saved'), () => (editing = false));
	const saving = $derived(
		keepable(
			{
				toCommand: (_form, id) =>
					nothing
						? null
						: issueCommand({
								id,
								type: 'contact.setBirthday',
								payload: {
									contactId: c.id,
									date: toSave.date,
									estimate: toSave.estimate,
									was: { date: opened.birthday, estimate: opened.estimate }
								}
							}),
				about: c.displayName,
				errorKey: 'birthdayError',
				// The form starts again on the birthday stored now, under the refusal.
				onRefused: async () => {
					await invalidateAll();
					restart();
				},
				onApplied: () => {
					removals.notify(t('components.saved'));
					editing = false;
				},
				onKept: () => (editing = false)
			},
			saved
		)
	);
	const switched = $derived(
		savedEnhance(removals, data.birthdayMuted ? t('dates.unmuted') : t('dates.hidden'))
	);

	/** The line under the fields, saying what saving would keep. */
	const problem = $derived(birthdayProblem(entry));
	const say = $derived.by(() => {
		if (nothing) return t('dates.birthday.yearBlank');
		return summary(toSave.date, toSave.estimate, today);
	});

	/** A deceased person's estimate is a year only, never an age. */
	function estimateText(read: { year: string; age: number | null }): string {
		return read.age === null
			? t('contact.around', { year: read.year })
			: t('dates.birthday.aboutAround', {
					age: t('contact.facts.estimatedAge', { age: read.age }),
					year: read.year
				});
	}

	function summary(date: string | null, estimate: string | null, now: string): string {
		const read = birthdayFact(
			{ birthday: date, estimatedBirthYear: estimate, isDeceased: c.isDeceased },
			now
		);
		if (read === null) return '';
		if (read.kind === 'estimate') return estimateText(read);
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
	{#if editing}
		<form
			method="POST"
			action="?/setBirthday"
			use:enhance={saving}
			class="flex flex-col gap-2"
			data-testid="birthday-form"
		>
			<span class="text-xs font-medium text-fg-muted">{t('contact.facts.birthday')}</span>
			<input type="hidden" name="date" value={toSave.date ?? ''} />
			<input type="hidden" name="estimate" value={toSave.estimate ?? ''} />
			<input type="hidden" name="wasDate" value={opened.birthday ?? ''} />
			<input type="hidden" name="wasEstimate" value={opened.estimate ?? ''} />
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
				{#if problem === null}
					<p class="flex min-h-11 items-center text-sm text-fg-muted" aria-live="polite">{say}</p>
				{:else}
					<p class="flex min-h-11 items-center text-sm text-danger" role="alert">
						{t(`components.dateField.${problem}`)}
					</p>
				{/if}
			</div>
			<label
				class="flex min-h-11 items-center gap-3 text-sm text-fg-muted"
				class:opacity-60={!choice.canGuess}
			>
				<input
					type="checkbox"
					class="size-5 shrink-0"
					disabled={!choice.canGuess}
					checked={entry.guessed}
					onchange={(event) => (entry.guessed = event.currentTarget.checked)}
				/>
				{t('dates.birthday.guessed')}
			</label>
			<FormError message={error} variant="inline" />
			<div class="flex flex-wrap justify-end gap-2">
				<Button variant="ghost" size="sm" type="button" onclick={() => (editing = false)}>
					{t('common.cancel')}
				</Button>
				<Button variant="primary" size="sm" disabled={nothing}>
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
					{estimateText(fact)}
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
				{#if line.canChange}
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
						fields={{ wasDate: data.birthday ?? '', wasEstimate: data.estimatedBirthYear ?? '' }}
						label={t('contact.removeDate', { what: t('contact.facts.birthday') })}
						removed={t('dates.birthday.removed')}
					/>
				{:else if line.canEnter}
					<Button variant="ghost" size="sm" type="button" onclick={edit}>
						{t('dates.birthday.enter')}
					</Button>
				{/if}
			</span>
		</div>
		{#if kept.length > 0}
			<ul class="flex flex-wrap gap-1.5 py-1" data-testid="kept-birthday">
				{#each kept as item (item.command.id)}
					<KeptChip
						{item}
						label={summary(
							item.command.payload.date ?? null,
							item.command.payload.estimate ?? null,
							today
						)}
					/>
				{/each}
			</ul>
		{/if}
		{#if line.showSwitch}
			<form
				method="POST"
				action={line.switchOn ? '?/muteDate' : '?/unmuteDate'}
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
						checked={line.switchOn}
						onchange={(event) => event.currentTarget.form?.requestSubmit()}
					/>
				</label>
			</form>
		{/if}
	{/if}
</div>
