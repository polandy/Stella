<script lang="ts">
	import Icon from '#lib/components/ui/Icon.svelte';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import type { AssistantSummary } from '#lib/assistant/settings.js';

	/*
	 * The assistant as the operator configured it (docs/dev/02 §2.28.7): read only — it is set in
	 * the server's environment, never here — and the key masked to a few characters at its ends.
	 */

	let { summary }: { summary: AssistantSummary } = $props();
	const t = useTranslate();
</script>

<section class="flex flex-col gap-3" data-testid="assistant-settings">
	<h2 class="text-sm font-medium text-fg-muted">{t('assistant.settings.heading')}</h2>
	<div class="flex items-start gap-4 rounded-app bg-card p-4 shadow-card">
		<span
			class="grid size-10 shrink-0 place-items-center rounded-full bg-primary-soft text-primary"
			aria-hidden="true"
		>
			<Icon name="sparkle" size={18} />
		</span>
		<div class="flex min-w-0 flex-1 flex-col gap-2">
			{#if summary.mode === 'demo'}
				<p class="text-sm text-fg">{t('assistant.settings.demo')}</p>
			{:else}
				<dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
					<dt class="text-fg-muted">{t('assistant.settings.address')}</dt>
					<dd class="font-mono break-all text-fg" data-testid="assistant-address">{summary.url}</dd>
					<dt class="text-fg-muted">{t('assistant.settings.model')}</dt>
					<dd class="font-mono break-all text-fg" data-testid="assistant-model">{summary.model}</dd>
					<dt class="text-fg-muted">{t('assistant.settings.key')}</dt>
					<dd class="font-mono text-fg" data-testid="assistant-key">
						{summary.key ?? t('assistant.settings.noKey')}
					</dd>
					<dt class="text-fg-muted">{t('assistant.settings.temperature')}</dt>
					<dd class="text-fg">{summary.temperature ?? t('assistant.settings.providerDefault')}</dd>
					<dt class="text-fg-muted">{t('assistant.settings.reasoningEffort')}</dt>
					<dd class="text-fg">
						{summary.reasoningEffort ?? t('assistant.settings.providerDefault')}
					</dd>
				</dl>
			{/if}
			<p class="text-sm text-fg-subtle">{t('assistant.settings.configured')}</p>
		</div>
	</div>
</section>
