<script lang="ts">
	import Icon from '#lib/components/ui/Icon.svelte';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import { revealPath, timeLeftLabel } from '#lib/privacy/veil.js';
	import { useVeil } from '#lib/privacy/veil.svelte.js';

	// A tap shows private entries for five minutes, after the device check where set up (docs/dev/02 §2.10.1); absent with nothing private or for a member who does not blur.
	const t = useTranslate();
	const veil = useVeil();
	const time = $derived(timeLeftLabel(veil.secondsLeft));
	const asks = $derived(revealPath(veil.device.status) === 'verify');
</script>

{#if veil.enabled && veil.windowOpen}
	<button
		type="button"
		onclick={() => veil.toggleAll()}
		class="flex items-center justify-center gap-1.5 rounded-control bg-card px-3 py-2 text-sm font-medium text-primary shadow-card pointer-coarse:min-h-11 pointer-coarse:min-w-11"
		aria-label={t('privacy.lock.lockAgain', { time })}
		data-testid="veil-lock"
	>
		<Icon name="unveiled" size={15} />
		<span class="hidden sm:inline">{t('privacy.lock.shown')} ·</span>
		<span class="tabular-nums">{time}</span>
	</button>
{:else if veil.enabled && veil.veiledCount > 0}
	<button
		type="button"
		onclick={() => veil.toggleAll()}
		class="flex items-center justify-center gap-1.5 rounded-control bg-card px-3 py-2 text-sm text-fg-muted shadow-card transition-colors hover:text-fg pointer-coarse:min-h-11 pointer-coarse:min-w-11"
		aria-label={t('privacy.lock.showAll', { n: veil.veiledCount })}
		data-testid="veil-lock"
	>
		<Icon name={asks ? 'deviceUnlock' : 'private'} size={15} />
		{t('privacy.lock.count', { n: veil.veiledCount })}
	</button>
{/if}
