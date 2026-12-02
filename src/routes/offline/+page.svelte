<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import { useTranslate } from '#lib/i18n/context.svelte.js';

	// The service worker's fallback (docs/dev/02 §2.18): loads nothing, as it is cached early and shown much later, when anything it read would be stale.
	const t = useTranslate();

	function retry() {
		location.reload();
	}
</script>

<svelte:head><title>{t('pwa.offline.title')}</title></svelte:head>

<main class="mx-auto grid min-h-dvh max-w-md place-items-center px-6">
	<EmptyState heading icon="offline" title={t('pwa.offline.title')} hint={t('pwa.offline.body')}>
		<Button variant="secondary" onclick={retry}>{t('pwa.offline.retry')}</Button>
	</EmptyState>
</main>
