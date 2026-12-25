<script lang="ts" module>
	// Each arrival at a `?died=1` address is answered once, so reopening the dates editor from a fact stays plain.
	const answered = new WeakSet<object>();
</script>

<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import DateField from '#lib/components/ui/DateField.svelte';
	import FormError from '#lib/components/ui/FormError.svelte';
	import { dayLabel } from '#lib/dates/labels.js';
	import { page } from '$app/state';
	import { asksForDeath, holdingPartner } from '#lib/people/identity-card.js';
	import { FIELD_SELECTOR, firstField } from '#lib/components/ui/first-field.js';
	import { tick, untrack } from 'svelte';
	import { enhance } from '#lib/forms/enhance.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { savedEnhance } from '#lib/undo/saved.js';
	import type { PersonForm, PersonPageData } from './types';

	// The death among a person's dates (docs/dev/02 §2.13.6): recorded, dated or taken back.
	let {
		data,
		form,
		today,
		onclose
	}: { data: PersonPageData; form: PersonForm; today: string; onclose: () => void } = $props();

	const i18n = useI18n();
	const t = i18n.t;
	const c = $derived(data.contact);
	const removals = useRemovals();

	/** The day of death, asked for on *Died* or *Change the day*, or after a refusal. */
	let recordingDeath = $state(false);
	let root = $state<HTMLElement>();
	// The menu's *Died …* opens the form (or keeps the recorded line) and takes the cursor there, once per address it arrived at.
	$effect(() => {
		const url = page.url;
		if (!asksForDeath(url) || answered.has(url)) return;
		answered.add(url);
		if (!untrack(() => c.isDeceased)) recordingDeath = true;
		void tick().then(() => {
			const controls = [...(root?.querySelectorAll<HTMLElement>(FIELD_SELECTOR) ?? [])];
			firstField(controls)?.focus();
		});
	});
	const partner = $derived(holdingPartner(data.relationships));
	const deathError = $derived(form && 'deathError' in form ? form.deathError : null);
	const deathOpen = $derived(recordingDeath || Boolean(deathError));
	const savedDeath = savedEnhance(removals, t('components.saved'), () => (recordingDeath = false));
</script>

<div bind:this={root} class="contents">
	{#if c.isDeceased && !deathOpen}
		<div class="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm" data-testid="death">
			<span class="w-24 shrink-0 text-fg-subtle">{t('dates.died')}</span>
			<span class="min-w-0 flex-1 text-fg">
				{c.deathDate ? dayLabel(i18n, c.deathDate) : t('dates.died.dayNotKnown')}
			</span>
			<Button variant="ghost" size="sm" type="button" onclick={() => (recordingDeath = true)}>
				{t(c.deathDate ? 'dates.died.changeDay' : 'dates.died.addDay')}
			</Button>
			<form method="POST" action="?/setDeath" use:enhance={savedDeath}>
				<input type="hidden" name="deceased" value="no" />
				<Button variant="ghost" size="sm">{t('dates.died.not')}</Button>
			</form>
		</div>
	{:else if deathOpen}
		<form
			method="POST"
			action="?/setDeath"
			use:enhance={savedDeath}
			class="grid gap-2"
			data-testid="record-death"
		>
			<input type="hidden" name="deceased" value="yes" />
			<span class="text-xs font-medium text-fg-muted">{t('dates.died.day')}</span>
			<DateField
				name="deathDay"
				value={c.deathDate ?? ''}
				max={today}
				stretch
				label={t('dates.died.day')}
			/>
			<p class="text-xs text-fg-subtle">{t('dates.died.hint')}</p>
			{#if partner && !c.isDeceased}
				<p class="text-xs text-fg-subtle" data-testid="death-widowed-hint">
					{partner.kind === 'marriage'
						? t('dates.died.widowsMarriage', { name: partner.name })
						: t('dates.died.widowsPartnership', { name: partner.name })}
				</p>
			{/if}
			<FormError message={deathError} variant="inline" />
			<span class="ml-auto flex gap-2">
				<Button
					variant="ghost"
					size="sm"
					type="button"
					onclick={() => (deathError ? onclose() : (recordingDeath = false))}
				>
					{t('common.cancel')}
				</Button>
				<Button variant="primary" size="sm">{t('common.save')}</Button>
			</span>
		</form>
	{:else}
		<div>
			<Button variant="ghost" size="sm" type="button" onclick={() => (recordingDeath = true)}>
				{t('dates.died.record')}
			</Button>
		</div>
	{/if}
</div>
