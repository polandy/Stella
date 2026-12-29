<script lang="ts">
	import { untrack } from 'svelte';
	import { normalizedForm } from '#lib/assistant/uniform.js';
	import Button from '#lib/components/ui/Button.svelte';
	import { FIELD } from '#lib/components/ui/field.js';
	import Spinner from '#lib/components/ui/Spinner.svelte';
	import { enhance } from '#lib/forms/enhance.js';
	import { STOCK_DESCRIPTION_MAX } from '#lib/gifts/stock.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';

	// Tries the form as it stands above (docs/dev/02 §2.28.17); every size is fixed, so no answer moves anything.

	let { wished }: { wished: string } = $props();
	const t = useTranslate();

	let example = $state(untrack(() => t('assistant.form.try.example')));
	let working = $state(false);
	let result = $state<string | null>(null);
	let note = $state('');
	let failed = $state(false);

	const idle = $derived(normalizedForm(wished) === '' || example.trim() === '');
</script>

<form
	method="POST"
	action="?/try"
	class="flex flex-col gap-2 rounded-app bg-card p-4 shadow-card"
	use:enhance={() => {
		working = true;
		failed = false;
		note = '';
		result = null;
		return async ({ result: answer }) => {
			working = false;
			if (answer.type === 'success') {
				const tried = answer.data?.tried as { text: string; seconds: number }; // cast: the `try` action's success shape
				result = tried.text;
				note = t('assistant.form.try.took', {
					seconds: tried.seconds,
					n: tried.text.length,
					max: STOCK_DESCRIPTION_MAX
				});
				return;
			}
			const said =
				answer.type === 'failure'
					? (answer.data?.assistantError ?? answer.data?.tryError)
					: undefined;
			failed = true;
			note = typeof said === 'string' ? said : t('assistant.form.try.failed');
		};
	}}
>
	<h2 class="font-semibold text-fg">{t('assistant.form.try.title')}</h2>
	<p class="text-sm text-fg-muted">{t('assistant.form.try.hint')}</p>
	<input type="hidden" name="form" value={wished} />
	<label class="flex flex-col gap-1">
		<span class="text-xs font-semibold text-fg-muted uppercase">
			{t('assistant.form.try.label')}
		</span>
		<textarea
			name="example"
			bind:value={example}
			maxlength={STOCK_DESCRIPTION_MAX}
			class="{FIELD} h-[101px] w-full resize-none px-3 py-2 text-sm"></textarea>
	</label>
	<div class="flex h-12 items-center gap-2 max-[359px]:h-24 max-[359px]:flex-col">
		<p
			role="status"
			class="flex min-w-0 flex-1 items-center gap-2 text-xs leading-4 max-[359px]:w-full {failed
				? 'text-danger'
				: 'text-fg-muted'}"
			data-testid="try-note"
		>
			{#if working}<Spinner />{/if}
			<span class="line-clamp-3">{working ? t('assistant.form.try.working') : note}</span>
		</p>
		<Button type="submit" icon="sparkle" class="w-42 shrink-0" disabled={working || idle}>
			{t('assistant.form.try.button')}
		</Button>
	</div>
	<span class="text-xs font-semibold text-fg-muted uppercase">
		{t('assistant.form.try.output')}
	</span>
	<div
		class="h-33 overflow-y-auto rounded-control bg-bg-sunken px-3 py-2 text-sm break-words whitespace-pre-line {result ===
		null
			? 'text-fg-muted'
			: 'text-fg'}"
		data-testid="try-result"
	>
		{result ?? t('assistant.form.try.placeholder')}
	</div>
</form>
