<script lang="ts">
	// Self-hosted fonts, no third-party CDN (docs/dev/04 §4.7).
	import '@fontsource-variable/instrument-sans';
	import '@fontsource-variable/newsreader';
	import '@fontsource-variable/newsreader/wght-italic.css';
	import '../app.css';
	import { APP_BACKGROUND } from '#lib/design/app-colors.js';
	import { provideI18n } from '#lib/i18n/context.svelte.js';
	import { APPLE_TOUCH_ICON } from '#lib/pwa/manifest.js';
	import type { LayoutData } from './$types';

	let { data, children }: { data: LayoutData; children: import('svelte').Snippet } = $props();

	// A getter, so a language change re-renders the copy without a reload.
	provideI18n(() => data.locale);
</script>

<svelte:head>
	<!-- A route, so name and description arrive translated; `use-credentials` sends the language cookie with the fetch (docs/dev/02 §2.18). -->
	<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials" />
	<link rel="apple-touch-icon" href={APPLE_TOUCH_ICON.src} />

	<!-- One per theme, so the browser's chrome matches the page. -->
	<meta name="theme-color" content={APP_BACKGROUND.light} media="(prefers-color-scheme: light)" />
	<meta name="theme-color" content={APP_BACKGROUND.dark} media="(prefers-color-scheme: dark)" />
</svelte:head>

{@render children()}
