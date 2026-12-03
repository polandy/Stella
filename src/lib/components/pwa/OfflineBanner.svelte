<script lang="ts">
	import { deviceClock } from '#lib/dates/device-clock.svelte.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { copyAge } from '#lib/pwa/copy-age.js';
	import { reachability } from '#lib/pwa/reachability.svelte.js';
	import Icon from '../ui/Icon.svelte';

	// Listens to the service worker, not `navigator.onLine` (see `#lib/pwa/reachability.js`), never polled; an old copy must never look current (docs/dev/02 §2.18).
	const i18n = useI18n();
	const t = i18n.t;
	const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
	const line = $derived(
		reachability.keptAt === null
			? t('pwa.offline.banner')
			: t('pwa.offline.bannerAsOf', {
					when: copyAge(i18n, reachability.keptAt, deviceClock.now(), zone)
				})
	);
</script>

<!-- The live region stays in the page so a screen reader announces the change (docs/dev/05 §5.9). -->
<div role="status" data-testid="offline-banner-region">
	{#if !reachability.reachable}
		<p
			data-testid="offline-banner"
			class="flex items-center justify-center gap-2 border-y border-warning/40 bg-warning-soft px-4 py-1.5 text-center text-sm font-medium text-fg"
		>
			<Icon name="offline" size={15} class="text-warning" />
			{line}
		</p>
	{/if}
</div>
