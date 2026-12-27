<script lang="ts">
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import NewsPoints from '#lib/components/whatsnew/NewsPoints.svelte';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import type { PageData } from './$types';

	// Every release with news, behind the version number (docs/dev/09 §9.4).
	let { data }: { data: PageData } = $props();
	const t = useTranslate();
</script>

<svelte:head><title>{t('whatsNew.pageTitle')}</title></svelte:head>

<main class="mx-auto flex w-full max-w-reading flex-col gap-8 px-4 py-6 md:px-6 md:py-10">
	<header>
		<h1 class="text-2xl font-semibold text-fg">{t('whatsNew.title')}</h1>
		<p class="text-fg-muted">{t('whatsNew.intro')}</p>
	</header>

	{#each data.news as release (release.version)}
		<section class="flex flex-col gap-3" aria-labelledby="news-{release.version}">
			<div class="flex flex-wrap items-center gap-2">
				<h2 id="news-{release.version}" class="text-sm font-semibold text-fg-muted">
					{t('whatsNew.version', { version: release.version })}
				</h2>
				{#if release.version === data.running}
					<span
						class="rounded-control bg-primary-soft px-2 py-0.5 text-xs font-medium tracking-wide text-primary uppercase"
					>
						{t('whatsNew.thisVersion')}
					</span>
				{/if}
			</div>
			<div class="rounded-app bg-card px-5 py-4 shadow-card">
				<NewsPoints points={release.points} detail="always" />
			</div>
		</section>
	{:else}
		<EmptyState icon="whatsNew" title={t('whatsNew.empty.title')} hint={t('whatsNew.empty.hint')} />
	{/each}
</main>
