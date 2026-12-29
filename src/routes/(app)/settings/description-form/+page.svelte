<script lang="ts">
	import { untrack } from 'svelte';
	import { formCard } from '#lib/assistant/form-page.js';
	import { DESCRIPTION_FORM_MAX } from '#lib/assistant/uniform.js';
	import DescriptionFormTry from '#lib/components/settings/DescriptionFormTry.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import { FIELD } from '#lib/components/ui/field.js';
	import FormError from '#lib/components/ui/FormError.svelte';
	import { enhance } from '#lib/forms/enhance.js';
	import { STOCK_DESCRIPTION_MAX } from '#lib/gifts/stock.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import type { ActionData, PageData } from './$types';

	// The household's form for a description (docs/dev/02 §2.28.17).

	let { data, form }: { data: PageData; form: ActionData } = $props();
	const t = useTranslate();

	let field = $state(untrack(() => form?.form ?? data.form));
	let justSaved = $state(false);

	const card = $derived(
		formCard({ field, stored: data.form, fallback: data.fallback, saved: justSaved })
	);

	const LINE = {
		default: 'assistant.form.isDefault',
		unsaved: 'assistant.form.unsaved',
		saved: 'assistant.form.saved',
		empty: 'assistant.form.empty'
	} as const;

	const RULES = ['facts', 'leftOut', 'plain'] as const;
	const CARD = 'flex flex-col gap-2 rounded-app bg-card p-4 shadow-card';
</script>

<svelte:head>
	<title>{t('common.pageTitle', { page: t('assistant.form.title') })}</title>
</svelte:head>

<main class="mx-auto flex w-full max-w-reading flex-col gap-4 px-4 py-6 md:px-6 md:py-10">
	<header class="flex flex-col gap-2">
		<h1 class="text-2xl font-semibold text-fg">{t('assistant.form.title')}</h1>
		<p class="text-sm text-fg-muted">{t('assistant.form.intro')}</p>
	</header>

	<form
		method="POST"
		action="?/save"
		class={CARD}
		use:enhance={() =>
			async ({ result, update }) => {
				await update({ reset: false });
				justSaved = result.type === 'success';
			}}
	>
		<label class="flex flex-col gap-1">
			<span class="text-xs font-semibold text-fg-muted uppercase">{t('assistant.form.yours')}</span>
			<textarea
				name="form"
				bind:value={field}
				oninput={() => (justSaved = false)}
				maxlength={DESCRIPTION_FORM_MAX}
				readonly={!data.isAdmin}
				class="{FIELD} h-58 w-full resize-none px-3 py-2 text-sm"></textarea>
		</label>
		<p
			class="h-5 truncate text-xs leading-5 text-fg-muted tabular-nums max-[359px]:h-10 max-[359px]:whitespace-normal"
			data-testid="form-line"
		>
			{t('assistant.form.count', { n: field.length, max: DESCRIPTION_FORM_MAX })}
			{#if data.isAdmin && card.line}· {t(LINE[card.line])}{/if}
		</p>
		<!-- Announces a save (WCAG 4.1.3); the line above would read its count out on every key. -->
		<p role="status" class="sr-only">{justSaved ? t('assistant.form.saved') : ''}</p>
		{#if data.isAdmin}
			<div class="flex flex-wrap justify-end gap-2">
				<Button
					type="button"
					class="w-46 min-w-0 shrink max-[359px]:w-full"
					disabled={!card.canReset}
					onclick={() => {
						field = data.fallback;
						justSaved = false;
					}}
				>
					{t('assistant.form.reset')}
				</Button>
				<Button type="submit" variant="primary" class="w-30 shrink-0" disabled={!card.canSave}>
					{t('assistant.form.save')}
				</Button>
			</div>
			<FormError message={form?.saveError} />
		{:else}
			<p class="text-sm text-fg-subtle">{t('assistant.form.adminOnly')}</p>
		{/if}
	</form>

	<section class={CARD}>
		<h2 class="font-semibold text-fg">{t('assistant.form.rules.title')}</h2>
		<ul class="list-disc pl-5 text-sm text-fg">
			{#each RULES as rule (rule)}
				<li>{t(`assistant.form.rules.${rule}`)}</li>
			{/each}
			<li>{t('assistant.form.rules.length', { max: STOCK_DESCRIPTION_MAX })}</li>
			<li>{t('assistant.form.rules.data')}</li>
		</ul>
		<p class="text-sm text-fg-muted">
			{t('assistant.form.rules.check', { max: STOCK_DESCRIPTION_MAX })}
		</p>
	</section>

	<section class={CARD} data-testid="form-destination">
		<h2 class="font-semibold text-fg">{t('assistant.form.where.title')}</h2>
		{#if data.summary.mode === 'demo'}
			<p class="text-sm text-fg">{t('assistant.form.where.demo')}</p>
		{:else}
			<p class="text-sm text-fg">{t('assistant.form.where.to')}</p>
			<p class="font-mono text-sm break-all text-fg">{data.summary.model} · {data.summary.url}</p>
			<p class="text-sm text-fg-muted">{t('assistant.form.where.note')}</p>
		{/if}
	</section>

	{#if data.isAdmin}
		<DescriptionFormTry wished={field} />
	{/if}
</main>
