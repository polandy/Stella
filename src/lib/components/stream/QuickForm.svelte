<script lang="ts">
	import { enhance } from '#lib/forms/enhance.js';
	import PersonSearchSelect from '#lib/components/people/PersonSearchSelect.svelte';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import FormError from '#lib/components/ui/FormError.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import Spinner from '#lib/components/ui/Spinner.svelte';
	import { INPUT } from '#lib/components/ui/inputs.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import type { SelectablePerson } from '#lib/people/select.js';
	import { contactSectionPath, type ContactSection } from '#lib/people/sections.js';
	import { reachability } from '#lib/pwa/reachability.svelte.js';
	import type { QuickProblem } from '#lib/stream/quick-forms.js';
	import { ANSWER_IN_PLACE, setIdOf } from '#lib/undo/saved-notice.js';
	import type { SubmitFunction } from '$app/forms';
	import { tick, untrack } from 'svelte';

	// What the two short forms under the write field share (docs/dev/02 §2.22.1): person, words, one choice; posts the person page's action and stays put.

	interface Props {
		/** Names the form. */
		name: string;
		people: SelectablePerson[];
		presetId: string | null;
		action: 'addGift' | 'addTodo';
		section: ContactSection;
		/** The key the action's refusal comes back under. */
		errorKey: 'giftError' | 'todoError';
		couldNotSave: string;
		personLabel: string;
		titleLabel: string;
		placeholder: string;
		choiceLabel: string;
		/** For the person chosen; the first stands until another of them is picked. */
		choices: (person: SelectablePerson | undefined) => readonly { value: string; label: string }[];
		saveLabel: string;
		check: (entry: { contactId: string; title: string }) => QuickProblem | null;
		problems: Record<QuickProblem, string>;
		/** What is posted beside the words. */
		fields: (choice: string, person: SelectablePerson | undefined) => Record<string, string>;
		oncancel: () => void;
		onsaved: (person: SelectablePerson, href: string, setId: string | null) => void;
	}
	let {
		name,
		people,
		presetId,
		action,
		section,
		errorKey,
		couldNotSave,
		personLabel,
		titleLabel,
		placeholder,
		choiceLabel,
		choices,
		saveLabel,
		check,
		problems,
		fields,
		oncancel,
		onsaved
	}: Props = $props();

	const t = useTranslate();
	const uid = $props.id();
	const personId = `${uid}-person`;
	const titleId = `${uid}-title`;
	const personErrorId = `${uid}-person-error`;
	const titleErrorId = `${uid}-title-error`;

	let contactId = $state(untrack(() => presetId ?? ''));
	let title = $state('');
	let choice = $state('');
	let problem = $state<QuickProblem | null>(null);
	let refusal = $state<string | null>(null);
	let busy = $state(false);
	let picked = $state<string[]>([]);
	let titleInput: HTMLInputElement | undefined = $state();

	const person = $derived(people.find((p) => p.id === contactId));
	const options = $derived(choices(person));
	// A choice the next person cannot have falls back to the first.
	const chosenValue = $derived(
		options.some((o) => o.value === choice) ? choice : (options[0]?.value ?? '')
	);

	async function pick(chosen: SelectablePerson) {
		contactId = chosen.id;
		if (problem === 'person') problem = null;
		await tick();
		titleInput?.focus();
	}

	async function remove() {
		contactId = '';
		picked = [];
		await tick();
		document.getElementById(personId)?.focus();
	}

	async function show(found: QuickProblem) {
		problem = found;
		// The picker reads `invalid` before it is focused, so its list does not cover the reason.
		await tick();
		if (found === 'person') document.getElementById(personId)?.focus();
		else titleInput?.focus();
	}

	const submit: SubmitFunction = ({ formData, cancel }) => {
		const found = check({ contactId, title });
		if (found || busy || !reachability.reachable) {
			cancel();
			if (found) void show(found);
			return;
		}
		problem = null;
		refusal = null;
		busy = true;
		for (const [key, value] of Object.entries(fields(chosenValue, person)))
			formData.set(key, value);
		formData.set(ANSWER_IN_PLACE, '1');
		const chosen = person;
		const href = contactSectionPath(contactId, section);
		return async ({ result, update }) => {
			if (result.type === 'success') {
				if (chosen) onsaved(chosen, href, setIdOf(result.data));
				return;
			}
			if (result.type === 'redirect') return update();
			const reason = result.type === 'failure' ? result.data?.[errorKey] : null;
			refusal = typeof reason === 'string' ? reason : couldNotSave;
			busy = false;
		};
	};
</script>

<form
	method="POST"
	action="{contactId ? `/contacts/${contactId}` : ''}?/{action}"
	use:enhance={submit}
	aria-label={name}
	tabindex="-1"
	{@attach (form: HTMLFormElement) => form.focus()}
	class="flex min-w-0 flex-col gap-3 rounded-app bg-card p-3 shadow-card outline-none"
	data-testid="quick-form"
>
	<div class="flex flex-col gap-1">
		<label for={personId} class="text-xs font-medium text-fg-muted">{personLabel}</label>
		{#if person}
			<span
				class="inline-flex w-fit max-w-full items-center gap-2 rounded-full bg-primary-soft py-0.5 pr-1 pl-1 text-sm font-semibold text-fg pointer-coarse:py-0"
				data-testid="quick-person"
			>
				<Avatar
					id={person.id}
					name={person.displayName}
					avatarPhotoId={person.avatarPhotoId}
					size={24}
				/>
				<span class="min-w-0 wrap-anywhere">{person.displayName}</span>
				<button
					id={personId}
					type="button"
					onclick={remove}
					aria-label={t('components.personSearch.remove', { name: person.displayName })}
					class="grid size-6 shrink-0 place-items-center rounded-full text-fg-muted hover:bg-bg hover:text-fg pointer-coarse:size-11"
				>
					<Icon name="remove" size={14} />
				</button>
			</span>
		{:else}
			<PersonSearchSelect
				id={personId}
				{people}
				name="personPick"
				bind:selectedIds={picked}
				onPick={pick}
				placeholder={t('home.forms.choosePerson')}
				invalid={problem === 'person'}
				describedBy={problem === 'person' ? personErrorId : undefined}
				class="pointer-coarse:py-0 [&_[role=combobox]]:pointer-coarse:min-h-11"
			/>
		{/if}
		<FormError
			message={problem === 'person' ? problems.person : null}
			id={personErrorId}
			variant="inline"
		/>
	</div>

	<div class="flex flex-col gap-1">
		<label for={titleId} class="text-xs font-medium text-fg-muted">{titleLabel}</label>
		<input
			bind:this={titleInput}
			id={titleId}
			name="title"
			autocomplete="off"
			bind:value={title}
			oninput={() => problem === 'title' && (problem = null)}
			{placeholder}
			aria-invalid={problem === 'title' || undefined}
			aria-describedby={problem === 'title' ? titleErrorId : undefined}
			class="{INPUT} w-full pointer-coarse:min-h-11"
		/>
		<FormError
			message={problem === 'title' ? problems.title : null}
			id={titleErrorId}
			variant="inline"
		/>
	</div>

	<fieldset class="flex min-w-0 flex-wrap gap-2">
		<legend class="mb-1 text-xs font-medium text-fg-muted">{choiceLabel}</legend>
		{#each options as option (option.value)}
			<label
				class="relative inline-flex min-h-8 cursor-pointer items-center rounded-full border border-border px-3 text-sm text-fg has-[:checked]:border-primary has-[:checked]:bg-primary-soft has-[:checked]:font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus-ring pointer-coarse:min-h-11"
			>
				<input
					type="radio"
					name="{uid}-choice"
					value={option.value}
					checked={chosenValue === option.value}
					onchange={() => (choice = option.value)}
					class="sr-only"
				/>
				{option.label}
			</label>
		{/each}
	</fieldset>

	<FormError message={refusal} variant="inline" />

	<div class="flex flex-wrap items-center justify-end gap-2">
		<Button
			variant="ghost"
			type="button"
			onclick={oncancel}
			disabled={busy}
			class="pointer-coarse:min-h-11"
		>
			{t('common.cancel')}
		</Button>
		<Button variant="primary" disabled={busy || !reachability.reachable} aria-busy={busy}>
			{#if busy}<Spinner />{/if}
			{saveLabel}
		</Button>
	</div>
	{#if !reachability.reachable}
		<p class="text-sm text-fg-muted" role="status">{t('home.forms.offline')}</p>
	{/if}
</form>
