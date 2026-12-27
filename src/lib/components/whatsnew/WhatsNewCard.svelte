<script module lang="ts">
	/** The version already read out in this tab; coming back to Home does not repeat it. */
	let announced: string | null = null;
</script>

<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import NewsPoints from './NewsPoints.svelte';
	import { enhance } from '#lib/forms/enhance.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import { reveal } from '#lib/motion/motion.svelte.js';
	import type { ReleaseNews } from '#lib/whatsnew/news.js';

	// Home's notice after an update (docs/dev/09 §9.4); whether it stands is `HomeNotice`'s.
	let {
		news,
		mark,
		onclose,
		onclosed
	}: {
		/** Newest first, never empty. */
		news: readonly ReleaseNews[];
		/** Stella's mark beside the heading. */
		mark: Snippet;
		onclose: () => void;
		/** The card has folded away. */
		onclosed: () => void;
	} = $props();

	const t = useTranslate();
	const newest = $derived(news[0]?.version ?? '');
	const oldest = $derived(news.at(-1)?.version ?? '');

	let card: HTMLElement | undefined = $state();
	let form: HTMLFormElement | undefined = $state();
	let spoken = $state('');

	onMount(() => {
		if (announced === newest) return;
		announced = newest;
		spoken = t('whatsNew.announce', { version: newest });
	});

	const OVERLAY =
		'[role="dialog"], [role="alertdialog"], [role="menu"], dialog[open], details[data-menu][open]';

	// Captured, so a dialog the same key closes is still there to be seen.
	function onEscape(event: KeyboardEvent) {
		if (event.key !== 'Escape' || event.isComposing) return;
		const focused = document.activeElement;
		const resting =
			!focused || focused === document.body || focused.id === 'content' || card?.contains(focused);
		const covered = [...document.querySelectorAll(OVERLAY)].some((el) => el.checkVisibility());
		if (resting && !covered) form?.requestSubmit();
	}

	function close() {
		// The button goes, so the page itself takes the focus, without a scroll.
		if (card?.contains(document.activeElement))
			document.getElementById('content')?.focus({ preventScroll: true });
		onclose();
	}
</script>

<svelte:window onkeydowncapture={onEscape} />

<section
	bind:this={card}
	out:reveal
	onoutroend={onclosed}
	class="mt-6 flex flex-col gap-4 rounded-app bg-card p-5 shadow-card"
	aria-labelledby="whats-new-title"
	data-testid="whats-new-card"
>
	<p class="sr-only" role="status">{spoken}</p>
	<header class="flex items-center gap-3">
		<span aria-hidden="true">{@render mark()}</span>
		<div class="min-w-0">
			<h2 id="whats-new-title" class="text-lg font-semibold text-fg">
				{news.length > 1 ? t('whatsNew.many') : t('whatsNew.one', { version: newest })}
			</h2>
			{#if news.length > 1}
				<p class="text-sm text-fg-muted">
					{t('whatsNew.range', { count: news.length, from: oldest, to: newest })}
				</p>
			{/if}
		</div>
	</header>

	{#if news.length === 1}
		<NewsPoints points={news[0]?.points ?? []} detail="wide" />
	{:else}
		{#each news as release, index (release.version)}
			<div class="flex flex-col gap-2">
				<h3
					class="flex items-center gap-3 text-xs font-semibold tracking-wider text-fg-muted uppercase"
				>
					{t('whatsNew.version', { version: release.version })}
					<span class="h-px flex-1 bg-border-subtle"></span>
				</h3>
				<NewsPoints points={release.points} detail={index === 0 ? 'wide' : 'never'} />
			</div>
		{/each}
	{/if}

	<footer class="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
		<!-- Loading the list already counts as opening it, so a hover must not. -->
		<a
			href="/settings/whats-new"
			data-sveltekit-preload-data="false"
			class="inline-flex min-h-11 items-center text-sm text-link hover:underline"
		>
			{t('whatsNew.all')}
		</a>
		<!-- Closed at once; when Stella is out of reach nothing is stored, and the next visit shows it again. -->
		<form
			bind:this={form}
			method="POST"
			action="/?/closeNews"
			use:enhance={() => {
				close();
				return () => {};
			}}
		>
			<input type="hidden" name="version" value={newest} />
			<Button type="submit">{t('whatsNew.gotIt')}</Button>
		</form>
	</footer>
</section>
