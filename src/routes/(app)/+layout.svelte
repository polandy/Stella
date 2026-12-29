<script lang="ts">
	import { afterNavigate, onNavigate, pushState } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import Button from '#lib/components/ui/Button.svelte';
	import ActivityIndicator from '#lib/components/ui/ActivityIndicator.svelte';
	import CommandPalette from '#lib/components/shell/CommandPalette.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import { useI18n, useTranslate } from '#lib/i18n/context.svelte.js';
	import { provideGivenNames } from '#lib/surnames/given-names.svelte.js';
	import { withGivenNames } from '#lib/surnames/given-names.js';
	import { coming, nav, peopleViews, phoneTabs, settings, work, type NavItem } from './shell-nav';
	import { PALETTE_COMMANDS, askHref } from './palette-commands.js';
	import Logo from '#lib/components/shell/Logo.svelte';
	import OfflineBanner from '#lib/components/pwa/OfflineBanner.svelte';
	import VeilLock from '#lib/components/shell/VeilLock.svelte';
	import AccountMenu from '#lib/components/shell/AccountMenu.svelte';
	import Toast from '#lib/components/ui/Toast.svelte';
	import { outbox } from '#lib/pwa/outbox.svelte.js';
	import { provideRemovals } from '#lib/undo/context.svelte.js';
	import { providePending } from '#lib/sync/context.svelte.js';
	import { provideGiftCurrency } from '#lib/gifts/currency.svelte.js';
	import { providePeopleContext } from '#lib/people/context.svelte.js';
	import { createDeviceUnlock } from '#lib/privacy/device-unlock.svelte.js';
	import { provideVeil } from '#lib/privacy/veil.svelte.js';
	import { reportNavigation } from '#lib/sync/pending.js';
	import { newPersonHref } from '#lib/people/new-person.js';
	import { followScroll, offersAddPerson, SHOWN_TOP_BAR } from '#lib/ui/top-bar.js';
	import { breadcrumbs, type CrumbData } from '#lib/ui/breadcrumbs.js';
	import { onMount, untrack, type Snippet } from 'svelte';
	import type { LayoutData } from './$types';
	import { keepShellCurrent } from './shell-lifecycle.svelte';

	let { data, children }: { data: LayoutData; children: Snippet } = $props();

	const t = useTranslate();

	const isActive = (item: { match: NavItem['match'] }) => item.match(page.url.pathname);

	// The trail from the route id + merged page data (contact/circle names, a circle's ancestors).
	const crumbs = $derived(breadcrumbs(page.route.id ?? '', page.data as CrumbData, page.params, t));

	// ⌘K / Ctrl+K opens the palette anywhere (docs/dev/05 §5.4), on the person opened last, or on *Write a moment* before anyone was.
	let paletteOpen = $state(false);
	// Disabled until mounted: the palette does nothing without JavaScript, and a click in the first moments must not be swallowed.
	let paletteReady = $state(false);
	onMount(() => (paletteReady = true));

	// The phone's top bar slides away on scroll down and back on scroll up (docs/dev/05 §5.4); `followScroll` decides.
	let topBar = $state(SHOWN_TOP_BAR);
	let topBarHeight = $state(0);
	let scroller: HTMLDivElement | undefined = $state();
	// A new page opens with its bar; the same page reloaded in place keeps the bar as it was.
	afterNavigate(({ from, to }) => {
		if (from && from.url.pathname === to?.url.pathname) return;
		topBar = { ...SHOWN_TOP_BAR, y: scroller?.scrollTop ?? 0 };
	});
	function onGlobalKeydown(event: KeyboardEvent) {
		if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey)) return;
		event.preventDefault();
		paletteOpen = !paletteOpen;
	}

	// A cross-fade between screens (docs/dev/05 §5.5); without the API or with reduced motion, a cut.
	onNavigate((navigation) => {
		if (!document.startViewTransition) return;
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		return new Promise((resolve) => {
			document.startViewTransition(async () => {
				resolve();
				await navigation.complete;
			});
		});
	});

	// One place for everything pending (docs/dev/05 §5.7), so a slow graph reload after a save does not read as nothing happening.
	const pending = providePending();
	// A navigation is reported like any work, so a short one stays under the store's delay; the rule is tested in `#lib/sync/pending.js`.
	$effect(() => {
		// The teardown ends the navigation it began.
		return reportNavigation(pending, navigating.to);
	});

	const removals = provideRemovals();
	// A last name given on any page is ⌘K's at once, before its undo window and reload (§2.2.4.4).
	const given = provideGivenNames();
	const i18n = useI18n();
	const palettePeople = $derived(withGivenNames(data.people, given.names, i18n.locale));
	providePeopleContext(() => data.peopleContext);
	provideGiftCurrency(() => data.giftCurrency);
	// Private entries stay blurred until asked for (docs/dev/02 §2.10.1): a tap shows one until the page is left, the five-minute window aside.
	const veil = provideVeil({
		enabled: () => data.user.blurPrivate,
		device: createDeviceUnlock(untrack(() => data.user)),
		onUnlockFailed: () => removals.notify(t('privacy.unlock.failed'))
	});
	afterNavigate(({ from, to }) => {
		if (from?.url.pathname !== to?.url.pathname) veil.leftPage();
	});
	afterNavigate(({ type }) => {
		if (type !== 'enter') void outbox.pageOpened();
	});
	keepShellCurrent({
		onStep: () => (paletteOpen = false),
		data: () => ({ userId: data.user.id, people: data.people, peopleStamp: data.peopleStamp }),
		removals,
		outboxPhrases: {
			photoTooLarge: t('home.outbox.photoTooLarge'),
			earlierVersion: t('home.outbox.earlierVersion')
		}
	});

	// On Home the pencil opens the sheet as shallow state, so it works while Stella is out of reach.
	function openComposer(event: MouseEvent) {
		if (page.url.pathname !== '/') return;
		event.preventDefault();
		pushState('/?compose', { compose: true });
	}

	const SIDE =
		'flex items-center gap-3 rounded-control py-2 pr-3 text-sm font-medium text-fg-muted transition-colors hover:bg-card hover:text-fg aria-[current=page]:bg-card aria-[current=page]:font-semibold aria-[current=page]:text-fg aria-[current=page]:shadow-card [&_svg]:text-fg-subtle aria-[current=page]:[&_svg]:text-primary';

	// The current tab is not told by colour alone (WCAG 1.4.1): semibold, under a bar along the top edge.
	const TAB =
		'relative flex min-w-0 flex-1 flex-col items-center gap-1 py-2.5 text-xs font-medium text-fg-subtle aria-[current=page]:font-semibold aria-[current=page]:text-primary';
	const TAB_MARK = 'absolute inset-x-1/4 top-0 h-0.5 rounded-b-full bg-primary';
</script>

{#snippet sideLink(item: NavItem, sub = false)}
	<!-- A sub-entry has no icon; its words start where the parent's do. -->
	<a
		href={item.href}
		aria-current={isActive(item) ? 'page' : undefined}
		class="{SIDE} {sub ? 'pl-10.25' : 'pl-3'}"
	>
		{#if !sub}<Icon name={item.icon} size={17} />{/if}
		{t(item.label)}
	</a>
{/snippet}

{#snippet tabFace(item: (typeof phoneTabs)[number])}
	{#if isActive(item)}<span class={TAB_MARK} aria-hidden="true"></span>{/if}
	<Icon name={item.icon} size={20} />
	<span class="w-full text-center whitespace-nowrap" data-testid="tab-label">{t(item.label)}</span>
{/snippet}

{#snippet tab(item: (typeof phoneTabs)[number])}
	{#if item.kind === 'link'}
		<a href={item.href} aria-current={isActive(item) ? 'page' : undefined} class={TAB}>
			{@render tabFace(item)}
		</a>
	{:else}
		<button type="button" onclick={() => (paletteOpen = true)} disabled={!paletteReady} class={TAB}>
			{@render tabFace(item)}
		</button>
	{/if}
{/snippet}

<svelte:window onkeydown={onGlobalKeydown} />

<!-- Fixed to the top of the window, so it never moves the page it reports on (docs/dev/05 §5.7). -->
<ActivityIndicator busy={pending.busy} label={pending.label ?? t('common.updating')} />
<CommandPalette
	people={palettePeople}
	commands={PALETTE_COMMANDS}
	bind:open={paletteOpen}
	userId={data.user.id}
	ask={data.assistant ? { href: askHref } : undefined}
/>
<Toast />

<!-- The visible height, not 100vh: a phone browser counts 100vh with its address bar hidden,
     so a shell that tall runs its foot under the fixed tab bar while the bar is showing. The
     body is held to the same height (`app.css`), so the document never scrolls: only `#content`
     does, and the motion helpers scroll it alone (`scrollTopToShow`, docs/dev/05 §5.11) — a scrolled
     document would carry the top bar and the sticky jump bar off the top of the screen. -->
<!-- The first stop for a keyboard: past the sidebar and the top bar to the page itself. -->
<a
	href="#content"
	class="sr-only z-50 rounded-control bg-card text-sm font-medium text-fg shadow-pop focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:px-3 focus:py-2"
>
	{t('nav.skipToContent')}
</a>

<div
	class="flex h-dvh w-full overflow-hidden bg-bg text-fg print:h-auto print:overflow-visible print:bg-transparent"
>
	<!-- Sidebar (desktop) -->
	<aside class="hidden w-60 shrink-0 flex-col gap-1 bg-bg-sunken p-3 md:flex print:hidden">
		<a href="/" class="mb-3 flex items-center px-2 py-1.5" aria-label={t('nav.stellaHome')}>
			<Logo size={26} wordmark welcomeTarget />
		</a>

		<nav aria-label={t('nav.main')} class="flex flex-col gap-1">
			{#each nav as item (item.href)}
				{@render sideLink(item)}
			{/each}
			{#each peopleViews as item (item.href)}
				{@render sideLink(item, true)}
			{/each}
		</nav>

		<nav
			aria-label={t('nav.more')}
			class="mt-3 flex flex-col gap-1 border-t border-border-subtle pt-3"
		>
			{@render sideLink(coming)}
			{#each work as item (item.href)}
				{@render sideLink(item, true)}
			{/each}
			<div class="mt-2 flex flex-col border-t border-border-subtle pt-3">
				{@render sideLink(settings)}
			</div>
		</nav>

		<div class="flex-1"></div>

		<AccountMenu userId={data.user.id} name={data.user.name} email={data.user.email} />
	</aside>

	<!-- Main column -->
	<div class="flex min-w-0 flex-1 flex-col">
		<!-- Slid up out of the shell rather than taken out of the flow, so the page follows it
		     smoothly; a keyboard reaching into it brings it back. -->
		<header
			bind:offsetHeight={topBarHeight}
			onfocusin={() => (topBar = { ...topBar, hidden: false })}
			style:--top-bar-height="{topBarHeight}px"
			class="flex items-center gap-3 px-4 py-3 transition-[margin-top] duration-350 ease-in-out motion-reduce:transition-none md:px-6 print:hidden {topBar.hidden
				? 'max-md:-mt-(--top-bar-height)'
				: ''}"
			data-testid="top-bar"
			data-hidden={topBar.hidden}
		>
			<!-- On Home a phone shows the logo instead of a trail that would only say "Home". -->
			{#if crumbs.length <= 1}
				<a
					href="/"
					class="flex items-center md:hidden pointer-coarse:min-h-11"
					aria-label={t('nav.stellaHome')}
				>
					<Logo size={26} wordmark welcomeTarget />
				</a>
			{:else}
				<!-- A phone shows only the way back, so a long name never wraps (docs/dev/05 §5.4). -->
				{@const parent = crumbs[crumbs.length - 2]}
				<nav aria-label={t('nav.breadcrumb')} class="min-w-0 text-sm md:hidden">
					<a
						href={parent.href}
						class="-ml-1 flex min-w-0 items-center gap-0.5 rounded-control py-1 pr-1 text-fg-muted hover:text-fg pointer-coarse:min-h-11 pointer-coarse:min-w-11"
						data-testid="back-crumb"
					>
						<Icon name="back" size={16} /><span class="truncate">{parent.label}</span>
					</a>
				</nav>
				<nav
					aria-label={t('nav.breadcrumb')}
					class="flex min-w-0 flex-wrap items-center gap-1.5 text-sm max-md:hidden"
				>
					{#each crumbs as crumb, i (i)}
						{#if i > 0}<span class="text-fg-subtle/60" aria-hidden="true">/</span>{/if}
						{#if crumb.href && i < crumbs.length - 1}
							<a
								href={crumb.href}
								class="inline-flex items-center justify-center text-fg-muted hover:text-fg pointer-coarse:min-h-11 pointer-coarse:min-w-11"
							>
								{crumb.label}
							</a>
						{:else}
							<span class="font-semibold text-fg" aria-current="page">{crumb.label}</span>
						{/if}
					{/each}
				</nav>
			{/if}

			<div class="ml-auto flex items-center gap-2">
				<VeilLock />
				<!-- On a phone the tab bar's Search opens the palette (docs/dev/05 §5.4). -->
				<button
					type="button"
					onclick={() => (paletteOpen = true)}
					disabled={!paletteReady}
					class="flex items-center justify-center gap-2 rounded-control bg-card px-3 py-2 text-sm text-fg-subtle shadow-card transition-colors hover:text-fg max-md:hidden pointer-coarse:min-h-11 pointer-coarse:min-w-11"
					aria-label={t('nav.search')}
					aria-keyshortcuts="Meta+K Control+K"
				>
					<Icon name="search" size={15} />
					<!-- The same words as the button's name, so a voice command can say what it reads (WCAG 2.5.3). -->
					<span class="hidden lg:inline">{t('nav.search')}</span>
					<kbd class="hidden rounded border border-border px-1 text-xs font-medium lg:inline">
						⌘K
					</kbd>
				</button>
				<!-- Secondary: the one filled action on a screen is the page's own (docs/dev/05 §5.1, §5.4). -->
				{#if offersAddPerson(page.route.id)}
					<!-- On a phone the People page has it. -->
					<span class="max-md:hidden">
						<Button variant="secondary" icon="addPerson" href={newPersonHref()}>
							{t('nav.addPerson')}
						</Button>
					</span>
				{/if}
				<!-- Wrapped: the button's own display rule would outrank a utility on the element. -->
				<span class="md:hidden">
					<Button variant="ghost" icon="settings" href="/settings" label={t('nav.settings')} />
				</span>
			</div>
		</header>

		<!-- Above the content, not the shell: what is read may be stale, not the navigation. -->
		<OfflineBanner />

		<!-- Page content -->
		<div
			id="content"
			tabindex="-1"
			bind:this={scroller}
			onscroll={({ currentTarget: page }) =>
				(topBar = followScroll(
					topBar,
					page.scrollTop,
					topBarHeight,
					page.scrollHeight - page.clientHeight
				))}
			class="flex-1 overflow-y-auto pb-16 md:pb-0 print:overflow-visible print:pb-0"
		>
			{@render children()}
		</div>
	</div>

	<!-- Bottom tab bar (mobile) -->
	<nav
		aria-label={t('nav.main')}
		class="fixed inset-x-0 bottom-0 z-20 flex border-t border-border-subtle bg-card md:hidden print:hidden"
	>
		{#each phoneTabs.slice(0, 2) as item (item.label)}
			{@render tab(item)}
		{/each}
		<a
			href="/?compose"
			onclick={openComposer}
			class="flex w-12 flex-none flex-col items-center py-2.5"
			aria-label={t('nav.writeMoment')}
		>
			<span
				class="-mt-4 grid size-11 place-items-center rounded-full bg-primary text-primary-fg shadow-pop"
			>
				<Icon name="write" size={21} />
			</span>
		</a>
		{#each phoneTabs.slice(2) as item (item.label)}
			{@render tab(item)}
		{/each}
	</nav>
</div>
