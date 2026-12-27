<script lang="ts">
	import { afterNavigate, beforeNavigate, goto, replaceState } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import { untrack } from 'svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import { nearEnd } from '#lib/components/ui/near-end.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import { shownPagesHref, withCompose } from '#lib/stream/pages.js';

	// Loads by itself in view, or by *Show older*, a plain link without script; the count is replaced in the URL so back returns to the same rows (docs/dev/02 §2.22.2).
	let {
		href,
		more,
		pages
	}: {
		/** The address showing one page more. */
		href: string;
		/** Whether anything older is left to load. */
		more: boolean;
		/** How many pages are shown; the end is only said once the reader has scrolled past one. */
		pages: number;
	} = $props();

	const t = useTranslate();

	let loading = $state(false);

	// The newest navigation wins: a foot load must not overtake the reader's, nor one the shell holds back (docs/dev/04 §4.9).
	let leaving = false;
	beforeNavigate(() => {
		if (!loading) leaving = true;
	});
	afterNavigate(() => {
		leaving = false;
	});

	// Closing a sheet a page landed under goes back to an entry that does not count that page.
	let sheetWasOpen = false;
	$effect(() => {
		const open = page.state.compose === true;
		const closed = sheetWasOpen && !open;
		sheetWasOpen = open;
		if (!closed) return;
		const shown = shownPagesHref(page.url, pages);
		// A real navigation: rewriting the address alone leaves Back loading the old count.
		if (shown) untrack(() => void loadMore(shown));
	});

	function loadNear() {
		if (leaving || navigating.to) return;
		void loadMore();
	}

	async function loadMore(target = href) {
		// `target` is taken at the call: the prop moves on once the page is in.
		if (loading) return;
		loading = true;
		try {
			// Kit reads the state once the data is in, so a sheet opened meanwhile stays.
			const state = {
				get compose() {
					return page.state.compose === true;
				}
			};
			await goto(target, { replace: true, reset: false, state });
			// `?compose` keeps the sheet open across a reload; a load another navigation overtook has not landed.
			if (page.state.compose && location.href.endsWith(target))
				replaceState(withCompose(target), page.state);
		} finally {
			loading = false;
		}
	}
</script>

<div
	{@attach more && nearEnd(loadNear, { page: href })}
	class="flex justify-center py-4"
	data-testid="stream-foot"
	data-pages={pages}
	data-loading={loading ? 'true' : 'false'}
>
	{#if more}
		<Button
			variant="ghost"
			size="sm"
			{href}
			aria-disabled={loading}
			onclick={(event: MouseEvent) => {
				// A modified click keeps the link's own meaning — a new tab, a new window.
				if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
				event.preventDefault();
				void loadMore();
			}}
		>
			{loading ? t('home.stream.loading') : t('home.stream.more')}
		</Button>
	{:else if pages > 1}
		<p class="text-xs text-fg-subtle">{t('home.stream.end')}</p>
	{/if}
	<span class="sr-only" aria-live="polite">{loading ? t('home.stream.loading') : ''}</span>
</div>
