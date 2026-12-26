<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import FormError from '#lib/components/ui/FormError.svelte';
	import Spinner from '#lib/components/ui/Spinner.svelte';
	import { INPUT } from '#lib/components/ui/inputs.js';
	import { enhance } from '#lib/forms/enhance.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import type { TypedName } from '#lib/people/new-person.js';
	import { reachability } from '#lib/pwa/reachability.svelte.js';
	import { checkQuickPerson, type QuickPersonProblem } from '#lib/stream/quick-forms.js';
	import type { SubmitFunction } from '$app/forms';
	import { tick, untrack } from 'svelte';

	// A new person from the write field (docs/dev/02 §2.22.1): posts the *Add person* page's action and follows to their page.

	interface Props {
		name: TypedName | null;
		textLost: boolean;
		oncancel: () => void;
		onadded: (firstName: string) => void;
	}
	let { name, textLost, oncancel, onadded }: Props = $props();

	const t = useTranslate();
	const uid = $props.id();
	const firstId = `${uid}-first`;
	const lastId = `${uid}-last`;
	const aboutId = `${uid}-about`;
	const errorId = `${uid}-error`;

	let firstName = $state(untrack(() => name?.firstName ?? ''));
	let lastName = $state(untrack(() => name?.lastName ?? ''));
	let description = $state('');
	let problem = $state<QuickPersonProblem | null>(null);
	let refusal = $state<string | null>(null);
	let busy = $state(false);

	// The second complaint is about either of two fields, and goes once one is filled.
	const open = $derived(
		problem && checkQuickPerson({ firstName, lastName, description }) === problem ? problem : null
	);

	async function show(found: QuickPersonProblem) {
		problem = found;
		await tick();
		document.getElementById(found === 'firstName' ? firstId : aboutId)?.focus();
	}

	const submit: SubmitFunction = ({ cancel }) => {
		const found = checkQuickPerson({ firstName, lastName, description });
		if (found || busy || !reachability.reachable) {
			cancel();
			if (found) void show(found);
			return;
		}
		problem = null;
		refusal = null;
		busy = true;
		const first = firstName.trim();
		return async ({ result, update }) => {
			if (result.type === 'redirect') {
				// Another redirect is the sign-in page.
				if (result.location.startsWith('/contacts/')) onadded(first);
				return update();
			}
			const reason = result.type === 'failure' ? result.data?.['error'] : null;
			refusal = typeof reason === 'string' ? reason : t('errors.contact.couldNotCreate');
			busy = false;
		};
	};
</script>

{#snippet field(id: string, label: string)}
	<label for={id} class="text-xs font-medium text-fg-muted">{label}</label>
{/snippet}

<form
	method="POST"
	action="/contacts/new"
	use:enhance={submit}
	aria-label={t('home.forms.person')}
	tabindex="-1"
	{@attach (form: HTMLFormElement) => form.focus()}
	class="flex min-w-0 flex-col gap-3 rounded-app bg-card p-3 shadow-card outline-none"
	data-testid="quick-form"
>
	<input type="hidden" name="visibility" value="shared" />
	<p class="text-sm text-fg-muted">{t('home.forms.personLead')}</p>

	<div class="flex flex-col gap-1">
		{@render field(firstId, t('home.forms.firstName'))}
		<input
			id={firstId}
			name="firstName"
			autocomplete="off"
			bind:value={firstName}
			aria-required="true"
			aria-invalid={open === 'firstName' || undefined}
			aria-describedby={open === 'firstName' ? errorId : undefined}
			class="{INPUT} w-full pointer-coarse:min-h-11"
		/>
		<FormError
			message={open === 'firstName' ? t('home.forms.needFirstName') : null}
			id={errorId}
			variant="inline"
		/>
	</div>

	<div class="flex flex-col gap-1">
		{@render field(lastId, t('home.forms.lastName'))}
		<input
			id={lastId}
			name="lastName"
			autocomplete="off"
			bind:value={lastName}
			class="{INPUT} w-full pointer-coarse:min-h-11"
		/>
	</div>

	<div class="flex flex-col gap-1">
		{@render field(
			aboutId,
			lastName.trim() ? t('home.forms.aboutOptional') : t('home.forms.about')
		)}
		<input
			id={aboutId}
			name="description"
			autocomplete="off"
			bind:value={description}
			placeholder={t('home.forms.aboutPlaceholder')}
			aria-invalid={open === 'knowThemBy' || undefined}
			aria-describedby={open === 'knowThemBy' ? errorId : undefined}
			class="{INPUT} w-full pointer-coarse:min-h-11"
		/>
		<FormError
			message={open === 'knowThemBy' ? t('errors.contact.needsSomethingToKnowThemBy') : null}
			id={errorId}
			variant="inline"
		/>
	</div>

	{#if textLost}
		<p class="text-sm text-fg-muted">{t('home.forms.textNotSaved')}</p>
	{/if}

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
			{t('home.forms.addPerson')}
		</Button>
	</div>
	{#if !reachability.reachable}
		<p class="text-sm text-fg-muted" role="status">{t('home.forms.offline')}</p>
	{/if}
</form>
