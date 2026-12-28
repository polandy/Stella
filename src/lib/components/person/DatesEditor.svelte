<script lang="ts">
	import { issueCommand } from '#lib/commands/issue.svelte.js';
	import Button from '#lib/components/ui/Button.svelte';
	import DateField from '#lib/components/ui/DateField.svelte';
	import FormError from '#lib/components/ui/FormError.svelte';
	import KeptChip from '#lib/components/pwa/KeptChip.svelte';
	import RemoveButton from '#lib/components/ui/RemoveButton.svelte';
	import { browser } from '$app/env';
	import { enhance } from '#lib/forms/enhance.js';
	import { isImportantDateKind } from '#lib/dates/kinds.js';
	import { dayLabel } from '#lib/dates/labels.js';
	import { estimatedAge } from '#lib/dates/partial-date.js';
	import { deviceDay, writersDay } from '#lib/dates/today.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { hasMessage } from '#lib/i18n/translate.js';
	import { keepable } from '#lib/pwa/keepable.js';
	import { isKept, type KeptOf } from '#lib/pwa/outbox.js';
	import { outbox } from '#lib/pwa/outbox.svelte.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { removalKey } from '#lib/undo/keys.js';
	import { savedEnhance } from '#lib/undo/saved.js';
	import { tick } from 'svelte';
	import DeathEditor from './DeathEditor.svelte';
	import FactEditor from './FactEditor.svelte';
	import { INPUT } from '../ui/inputs';
	import type { PersonForm, PersonPageData } from './types';

	// Every date of a person in one editor (docs/dev/02 §2.13); opened on a person with no dates, it starts on the form.
	let { data, form, onclose }: { data: PersonPageData; form: PersonForm; onclose: () => void } =
		$props();

	const i18n = useI18n();
	const t = i18n.t;
	const c = $derived(data.contact);

	/** A stored vocabulary value in the viewer's language. */
	const kindLabel = (kind: string): string => {
		const key = `contact.dateKind.${kind}`;
		return hasMessage(key) ? t(key) : kind;
	};

	// A date on its way out (docs/dev/02 §2.23) is gone from the list while its undo window is open.
	const removals = useRemovals();
	const visibleDates = $derived(
		data.dates.filter((date) => !removals.isPending(removalKey('date', date.id)))
	);
	// Dates added offline: dashed chips above the real ones until sent (docs/dev/02 §2.18).
	const keptDates = $derived(
		outbox.mine.filter(
			(item): item is KeptOf<'date.add'> =>
				isKept(item, 'date.add') && item.command.payload.contactId === c.id
		)
	);
	const keptEstimates = $derived(
		outbox.mine.filter(
			(item): item is KeptOf<'contact.birthEstimate'> =>
				isKept(item, 'contact.birthEstimate') && item.command.payload.contactId === c.id
		)
	);
	// The estimate on its way out (docs/dev/02 §2.23); the row has no id of its own.
	const ESTIMATE_KEY = 'birth-estimate';
	const estimate = $derived(
		removals.isPending(removalKey('date', ESTIMATE_KEY)) ? null : data.estimatedBirthYear
	);
	// The profile's birthday on its way out; only once sent do its estimate and switch go too (docs/dev/02 §2.13.2).
	const BIRTHDAY_KEY = 'birthday';
	const birthday = $derived(
		removals.isPending(removalKey('date', BIRTHDAY_KEY)) ? null : data.birthday
	);
	const holdsAny = $derived(
		visibleDates.length > 0 ||
			keptDates.length > 0 ||
			keptEstimates.length > 0 ||
			birthday !== null ||
			estimate !== null
	);

	/** The add form: open from the start when there is nothing to list, or after a refusal. */
	let adding = $state(false);
	// A birthday may be given as an age instead of a year (docs/dev/02 §2.13).
	let addKind = $state<string>();
	const today = $derived(writersDay(data.today, browser ? deviceDay() : null));
	// Adding the real birthday starts from the estimate: a day and month then make a full date.
	const initialAge = $derived(
		estimate === null || c.isDeceased ? '' : String(estimatedAge(estimate, today) ?? '')
	);
	const addOpen = $derived(adding || !holdsAny || (form?.dateError ?? null) !== null);

	let addForm = $state<HTMLFormElement>();
	async function startAdding() {
		adding = true;
		await tick();
		addForm?.querySelector<HTMLElement>('select')?.focus();
	}

	const saved = savedEnhance(removals, t('components.saved'), () => (adding = false));
	const dateForm = $derived(
		keepable(
			{
				toCommand: (formData, id) => {
					const kind = String(formData.get('kind') ?? '');
					// The date field posts `--MM-DD` itself when the year was left blank (docs/dev/02 §2.13).
					const date = String(formData.get('date') ?? '').trim();
					// An age alone is an estimated birth year, kept on the person (docs/dev/02 §2.13.1).
					const year = String(formData.get('birthYearEstimate') ?? '');
					if (kind === 'birthday' && !date && year) {
						return issueCommand({
							id,
							type: 'contact.birthEstimate',
							payload: { contactId: c.id, year }
						});
					}
					if (!isImportantDateKind(kind) || !date) return null;
					return issueCommand({
						id,
						type: 'date.add',
						payload: {
							contactId: c.id,
							kind,
							label: String(formData.get('label') ?? '').trim() || null,
							date,
							recursYearly: formData.get('recursYearly') !== null,
							remind: formData.get('remind') !== null
						}
					});
				},
				about: c.displayName,
				errorKey: 'dateError',
				onApplied: () => {
					removals.notify(t('components.saved'));
					adding = false;
				},
				onKept: () => (adding = false)
			},
			saved
		)
	);
</script>

<FactEditor icon="calendar" label={t('contact.section.dates')} name="dates" {onclose}>
	{#if keptDates.length > 0 || keptEstimates.length > 0}
		<ul class="flex flex-wrap gap-1.5" data-testid="kept-dates">
			{#each keptEstimates as item (item.command.id)}
				<KeptChip
					{item}
					label={`${t('contact.facts.ageEstimate')} · ${t('contact.around', { year: item.command.payload.year })}`}
				/>
			{/each}
			{#each keptDates as item (item.command.id)}
				<KeptChip
					{item}
					label={`${item.command.payload.label ?? kindLabel(item.command.payload.kind)} · ${dayLabel(i18n, item.command.payload.date)}`}
				/>
			{/each}
		</ul>
	{/if}
	{#if birthday || estimate || visibleDates.length > 0}
		<ul class="flex flex-col gap-1.5 text-sm" data-testid="dates-list">
			{#if estimate}
				{@const age = c.isDeceased ? null : estimatedAge(estimate, today)}
				<li class="flex items-center gap-3">
					<span class="w-24 shrink-0 text-fg-subtle">
						{age === null ? t('contact.facts.born') : t('contact.facts.ageEstimate')}
					</span>
					<span class="flex-1 truncate text-fg">
						{age === null
							? t('contact.around', { year: estimate })
							: t('contact.facts.estimatedAge', { age })}
					</span>
					<span class="text-xs text-fg-subtle">{t('contact.estimated')}</span>
					<RemoveButton
						kind="date"
						id={ESTIMATE_KEY}
						action="?/removeBirthEstimate"
						fields={{}}
						label={t('contact.removeDate', { what: t('contact.facts.ageEstimate') })}
						removed={t('contact.dateRemoved')}
					/>
				</li>
			{/if}
			{#if birthday}
				<li class="flex items-center gap-3" data-testid="profile-birthday">
					<span class="w-24 shrink-0 text-fg-subtle">{t('contact.facts.birthday')}</span>
					<span class="flex-1 truncate text-fg">{dayLabel(i18n, birthday)}</span>
					{#if data.birthdayMuted}
						<span class="text-xs text-fg-subtle" title={t('contact.mutedHint')}>
							{t('contact.muted')}
						</span>
						<form
							method="POST"
							action="?/unmuteDate"
							use:enhance={savedEnhance(removals, t('dates.unmuted'))}
						>
							<input type="hidden" name="contactId" value={c.id} />
							<button
								type="submit"
								class="text-xs text-link hover:underline pointer-coarse:min-h-6"
								aria-label={t('dates.unmuteFor', { what: t('contact.facts.birthday') })}
							>
								{t('dates.unmute')}
							</button>
						</form>
					{/if}
					<RemoveButton
						kind="date"
						id={BIRTHDAY_KEY}
						action="?/removeBirthday"
						fields={{}}
						label={t('contact.removeDate', { what: t('contact.facts.birthday') })}
						removed={t('contact.dateRemoved')}
					/>
				</li>
			{/if}
			{#each visibleDates as d (d.id)}
				<li class="flex items-center gap-3">
					<span class="w-24 shrink-0 truncate text-fg-subtle">{d.label ?? kindLabel(d.kind)}</span>
					<span class="flex-1 truncate text-fg">{dayLabel(i18n, d.date)}</span>
					{#if !d.recursYearly}<span class="text-xs text-fg-subtle">{t('contact.once')}</span>{/if}
					{#if !d.remind}
						<span class="text-xs text-fg-subtle" title={t('contact.mutedHint')}>
							{t('contact.muted')}
						</span>
						<form
							method="POST"
							action="?/unmuteDate"
							use:enhance={savedEnhance(removals, t('dates.unmuted'))}
						>
							<input type="hidden" name="contactId" value={c.id} />
							<input type="hidden" name="dateId" value={d.id} />
							<button
								type="submit"
								class="text-xs text-link hover:underline pointer-coarse:min-h-6"
								aria-label={t('dates.unmuteFor', { what: d.label ?? kindLabel(d.kind) })}
							>
								{t('dates.unmute')}
							</button>
						</form>
					{/if}
					<RemoveButton
						kind="date"
						id={d.id}
						action="?/removeDate"
						fields={{ dateId: d.id }}
						label={t('contact.removeDate', { what: d.label ?? kindLabel(d.kind) })}
						removed={t('contact.dateRemoved')}
					/>
				</li>
			{/each}
		</ul>
	{/if}

	{#if visibleDates.some((d) => !d.remind) || (birthday && data.birthdayMuted)}
		<!-- A title is no hint on a phone, so the explanation is text (docs/dev/02 §2.13.2). -->
		<p class="text-xs text-fg-subtle" data-testid="muted-hint">{t('contact.mutedHint')}</p>
	{/if}

	<DeathEditor {data} {form} {today} {onclose} />

	{#if addOpen}
		<!-- One column with one left and one right edge: the checkboxes share a line with their save button. -->
		<form
			bind:this={addForm}
			method="POST"
			action="?/addDate"
			use:enhance={dateForm}
			class="grid gap-2"
			data-testid="add-date"
		>
			{#if holdsAny}
				<span class="text-xs font-medium text-fg-muted">{t('contact.dates.another')}</span>
			{/if}
			<select
				data-autofocus
				name="kind"
				bind:value={addKind}
				aria-label={t('contact.kind')}
				class="w-full {INPUT}"
			>
				{#each data.dateKinds as kind (kind)}
					<option value={kind}>{kindLabel(kind)}</option>
				{/each}
			</select>
			<DateField
				name="date"
				required
				allowYearUnknown
				stretch
				ageOn={addKind === 'birthday' ? today : undefined}
				estimateName="birthYearEstimate"
				{initialAge}
				label={t('contact.day')}
			/>
			<input
				name="label"
				placeholder={t('contact.dateNamePlaceholder')}
				aria-label={t('contact.dateNameForCustom')}
				class="w-full {INPUT}"
			/>
			<FormError message={form?.dateError} variant="inline" />
			<div class="flex flex-wrap items-center gap-x-4 gap-y-2">
				<label class="flex items-center gap-1.5 text-sm text-fg-muted">
					<input type="checkbox" name="recursYearly" checked />
					{t('contact.everyYear')}
				</label>
				<label class="flex items-center gap-1.5 text-sm text-fg-muted">
					<input type="checkbox" name="remind" checked />
					{t('contact.showOnHome')}
				</label>
				<span class="ml-auto flex gap-2">
					<Button variant="ghost" size="sm" type="button" onclick={onclose}>
						{t('common.cancel')}
					</Button>
					<Button variant="primary" size="sm">{t('common.add')}</Button>
				</span>
			</div>
		</form>
	{:else}
		<div class="flex flex-wrap items-center gap-2">
			<Button
				variant="ghost"
				size="sm"
				icon="add"
				type="button"
				onclick={startAdding}
				data-autofocus
			>
				{t('contact.dates.add')}
			</Button>
			<Button variant="primary" size="sm" type="button" class="ml-auto" onclick={onclose}>
				{t('common.done')}
			</Button>
		</div>
	{/if}
</FactEditor>
