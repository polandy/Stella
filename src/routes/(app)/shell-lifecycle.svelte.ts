import { afterNavigate, beforeNavigate, goto, invalidate, refreshAll } from '$app/navigation';
import { page } from '$app/state';
import { useTranslate } from '#lib/i18n/context.svelte.js';
import { announceMember } from '#lib/pwa/member-binding.js';
import { outbox } from '#lib/pwa/outbox.svelte.js';
import { reachability } from '#lib/pwa/reachability.svelte.js';
import { loadsMorePages } from '#lib/stream/pages.js';
import { refreshPeopleIfChanged, shellReloads } from '#lib/sync/people-freshness.js';
import type { Removals } from '#lib/undo/context.svelte.js';
import { navigationTurns, repeatedSteps, stepsHome } from '#lib/undo/navigation-turns.js';
import { onMount, untrack } from 'svelte';
import { ACCOUNT_LINKED_NOTICE_MS, takeAccountLinked } from './account-linked';

// Called once while the layout initialises, so the navigation hooks register with it.

export interface ShellLifecycle {
	/** Read on every call: the layout's data changes under it. */
	data(): { userId: string; people: unknown; peopleStamp: string };
	removals: Removals;
	/** The outbox's messages, in the viewer's language. */
	outboxPhrases: { photoTooLarge: string; earlierVersion: string };
	/** Called as a back or forward step starts, not on arrival: a slow page would sit behind the open finder, and one opened meanwhile would be shut. */
	onStep(): void;
}

export function keepShellCurrent({ data, removals, outboxPhrases, onStep }: ShellLifecycle): void {
	const t = useTranslate();
	onMount(() => {
		if (!takeAccountLinked(document)) return;
		const link = { label: t('nav.settings'), href: '/settings' };
		removals.notifyWithLink(t('auth.sso.linked'), link, ACCOUNT_LINKED_NOTICE_MS);
	});

	// Reloaded after a navigation and when the tab returns, if anyone changed them (docs/dev/04 §4.9).
	const refreshPeople = () =>
		void refreshPeopleIfChanged(
			{
				fetchStamp: async () => {
					const answer = await fetch('/api/people/stamp');
					if (!answer.ok) throw new Error(`people stamp: ${answer.status}`);
					return ((await answer.json()) as { stamp: string }).stamp;
				},
				reload: () => invalidate('app:people', true)
			},
			data().peopleStamp
		);
	// A navigation that reloaded the shell (a form submit, an invalidation) is fresh already.
	const shell = shellReloads(untrack(() => data().people));
	afterNavigate((navigation) => {
		if (shell.reloadedSinceLastLook(data().people)) return;
		if (navigation.type !== 'enter') refreshPeople();
	});

	// Leaving ends the undo window (docs/dev/04 §4.9): a navigation waits for the requests; an unload or native form post (never replayed as a GET) sends them with keepalive.
	const turns = navigationTurns();
	const steps = repeatedSteps();
	const home = stepsHome();
	// The window's own event, since SvelteKit's navigation hooks stay silent while another page is loading.
	onMount(() => {
		const onPopState = () => {
			if (home.landed(location.href)) return;
			if (!steps.wasRepeat()) onStep();
		};
		window.addEventListener('popstate', onPopState);
		return () => window.removeEventListener('popstate', onPopState);
	});
	beforeNavigate((navigation) => {
		// Taken for every navigation, so a newer one retires any held back below.
		const stillLatest = turns.take();
		if (removals.snapshot.removals.length === 0) return;
		if (navigation.type === 'leave' || navigation.type === 'form' || !navigation.to) {
			void removals.flush();
			return;
		}
		const { from, to } = navigation;
		if (from && loadsMorePages(from.url, to.url)) return;
		const delta = navigation.type === 'popstate' ? navigation.delta : 0;
		navigation.cancel();
		// Both: a native hash link moves `page.url` and leaves an earlier shallow address standing.
		if (delta) home.started(page.url.href, ...(page.shallow ? [page.shallow.url.href] : []));
		void (async () => {
			// Before the router is back, a relative form action would post to the other page, and a repeated step would overtake it.
			await home.settled();
			if (!stillLatest()) return;
			await removals.flush();
			if (!stillLatest()) return;
			if (delta) steps.repeat(() => history.go(delta));
			else void goto(to.url);
		})();
	});
	onMount(() => {
		const flush = () => void removals.flush();
		window.addEventListener('pagehide', flush);
		return () => window.removeEventListener('pagehide', flush);
	});

	// Kept moments (docs/dev/02 §2.18.1) are sent on open, reconnect, tab return and network join — never on a timer; a page-data reload reads back what Stella took.
	// The worker keeps pages for one member: another id empties them, so it is told before any is read.
	onMount(() => {
		if (!('serviceWorker' in navigator)) return;
		const worker = navigator.serviceWorker;
		const tell = () => worker.controller?.postMessage(announceMember(data().userId));
		tell();
		void worker.ready.then(tell);
		worker.addEventListener('controllerchange', tell);
		return () => worker.removeEventListener('controllerchange', tell);
	});
	onMount(() => {
		void outbox
			.start(data().userId, () => void refreshAll(), outboxPhrases)
			.catch(() => {
				// No IndexedDB (a private window in some browsers): nothing can have been kept.
			});
		const onVisible = () => {
			if (document.visibilityState !== 'visible') return;
			void outbox.refresh().then(() => outbox.send());
			refreshPeople();
		};
		// A hint, not proof: it fires when the phone joins a network — the home Wi-Fi, say.
		const onOnline = () => void outbox.send();
		document.addEventListener('visibilitychange', onVisible);
		window.addEventListener('online', onOnline);
		return () => {
			document.removeEventListener('visibilitychange', onVisible);
			window.removeEventListener('online', onOnline);
		};
	});
	$effect(() => {
		if (reachability.reachable) void outbox.send();
	});
}
