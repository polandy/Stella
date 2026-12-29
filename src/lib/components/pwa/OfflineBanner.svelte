<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { deviceClock } from '#lib/dates/device-clock.svelte.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { copyAge } from '#lib/pwa/copy-age.js';
	import { editedFields } from '#lib/pwa/edited-fields.js';
	import { outbox } from '#lib/pwa/outbox.svelte.js';
	import { reachability } from '#lib/pwa/reachability.svelte.js';
	import { onMount } from 'svelte';
	import Button from '../ui/Button.svelte';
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

	// This line stands on every page, so here a device store that did not open is asked again (docs/dev/02 §2.18.1).
	afterNavigate(({ from }) => {
		if (from) void outbox.pageOpened();
	});

	const fields = editedFields();
	/** A field on its way to being edited; a press on a tick box or a file field focuses it too. */
	function enter(target: EventTarget | null) {
		if (
			target instanceof HTMLInputElement ||
			target instanceof HTMLTextAreaElement ||
			target instanceof HTMLSelectElement
		)
			fields.entered(target);
	}
	onMount(() => {
		// One that took the focus before this ran.
		enter(document.activeElement);
	});

	/** A whole page load, which the login proxy answers with its sign-in and then sends back here; in a new tab when this page holds unsaved text. */
	function signInAgain() {
		if (fields.any()) window.open(location.href, '_blank');
		else location.reload();
	}
</script>

<svelte:document onfocusincapture={(event) => enter(event.target)} />

<!-- The live region stays in the page so a screen reader announces the change (docs/dev/05 §5.9). -->
<div role="status" data-testid="offline-banner-region">
	{#if reachability.signInNeeded}
		<div
			data-testid="sign-in-banner"
			class="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-y border-warning/40 bg-warning-soft px-4 py-1.5 text-center text-sm font-medium text-fg"
		>
			<p class="flex items-center gap-2">
				<Icon name="passkey" size={15} class="shrink-0 text-warning" />
				{t('pwa.signIn.banner')}
			</p>
			<Button size="sm" onclick={signInAgain}>{t('pwa.signIn.action')}</Button>
		</div>
	{:else if !reachability.reachable}
		<p
			data-testid="offline-banner"
			class="flex items-center justify-center gap-2 border-y border-warning/40 bg-warning-soft px-4 py-1.5 text-center text-sm font-medium text-fg"
		>
			<Icon name="offline" size={15} class="text-warning" />
			{line}
		</p>
	{/if}
</div>
