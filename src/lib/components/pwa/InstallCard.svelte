<script lang="ts">
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import { install } from '#lib/pwa/install.svelte.js';
	import { installRouteFor } from '#lib/pwa/install-route.js';
	import Button from '../ui/Button.svelte';
	import Icon from '../ui/Icon.svelte';

	// In Settings rather than a prompt over the app, as a banner interrupts and the browser suppresses its own once dismissed (docs/dev/02 §2.18).
	const t = useTranslate();

	/* Which menu path to name when there is no button; the server cannot know, the browser corrects it. */
	const route = $derived(
		typeof navigator === 'undefined'
			? 'other'
			: installRouteFor({
					userAgent: navigator.userAgent,
					maxTouchPoints: navigator.maxTouchPoints
				})
	);
</script>

<section id="install" class="flex scroll-mt-20 flex-col gap-3" data-testid="install-card">
	<h2 class="text-sm font-medium text-fg-muted">{t('pwa.install.heading')}</h2>
	<div class="flex items-center gap-4 rounded-app bg-card p-4 shadow-card">
		<span
			class="grid size-10 shrink-0 place-items-center rounded-full bg-primary-soft text-primary"
			aria-hidden="true"
		>
			<Icon name="install" size={18} />
		</span>
		<div class="min-w-0 flex-1">
			<p class="font-medium text-fg">{t('pwa.install.label')}</p>
			<p class="text-sm text-fg-muted">
				{#if install.state === 'installed'}
					{t('pwa.install.installed')}
				{:else if install.state === 'ready'}
					{t('pwa.install.hint')}
				{:else}
					{t(`pwa.install.byHand.${route}`)}
				{/if}
			</p>
		</div>
		{#if install.state === 'ready'}
			<Button variant="secondary" size="sm" onclick={() => install.offer()}>
				{t('pwa.install.action')}
			</Button>
		{/if}
	</div>
</section>
