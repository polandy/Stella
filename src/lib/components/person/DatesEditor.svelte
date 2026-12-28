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
	import BirthdayLine from './BirthdayLine.svelte';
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

	/** The add form: open from the start when there is nothing to list, or after a refusal. */
	let adding = $state(false);
	const today = $derived(writersDay(data.today, browser ? deviceDay() : null));
	const addOpen = $derived(adding || (form?.dateError ?? null) !== null);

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
	<BirthdayLine {data} {form} {today} />
	{#if visibleDates.length > 0}
		<ul class="flex flex-col border-t border-border-subtle text-sm" data-testid="dates-list">
			{#each visibleDates as d (d.id)}
				{@const name = d.label ?? kindLabel(d.kind)}
				<li class="grid min-h-11 grid-cols-[6rem_minmax(0,1fr)_auto] items-center gap-x-3 py-1">
					<span class="[overflow-wrap:anywhere] text-fg-subtle">{name}</span>
					<span class="min-w-0 [overflow-wrap:anywhere] text-fg">
						<span class="whitespace-nowrap">{dayLabel(i18n, d.date)}</span>
						{#if !d.recursYearly}<span class="text-xs text-fg-subtle">
								· {t('contact.once')}
							</span>{/if}
						{#if !d.remind}
							<span class="block text-xs text-fg-subtle">
								{t('contact.muted')} ·
								<form
									method="POST"
									action="?/unmuteDate"
									use:enhance={savedEnhance(removals, t('dates.unmuted'))}
									class="inline"
								>
									<input type="hidden" name="contactId" value={c.id} />
									<input type="hidden" name="dateId" value={d.id} />
									<button
										type="submit"
										class="text-link hover:underline pointer-coarse:min-h-6"
										aria-label={t('dates.unmuteFor', { what: name })}
									>
										{t('dates.unmute')}
									</button>
								</form>
							</span>
						{/if}
					</span>
					<RemoveButton
						kind="date"
						id={d.id}
						action="?/removeDate"
						fields={{ dateId: d.id }}
						label={t('contact.removeDate', { what: name })}
						removed={t('contact.dateRemoved')}
					/>
				</li>
			{/each}
		</ul>
	{/if}

	{#if visibleDates.some((d) => !d.remind)}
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
			<span class="text-xs font-medium text-fg-muted">{t('contact.dates.another')}</span>
			<select data-autofocus name="kind" aria-label={t('contact.kind')} class="w-full {INPUT}">
				{#each data.dateKinds.filter((kind) => kind !== 'birthday') as kind (kind)}
					<option value={kind}>{kindLabel(kind)}</option>
				{/each}
			</select>
			<DateField name="date" required allowYearUnknown stretch label={t('contact.day')} />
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
