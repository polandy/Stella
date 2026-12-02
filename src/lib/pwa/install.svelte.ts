import { browser } from '$app/env';
import { installStateFrom, type InstallState } from './install-state';

// Chromium fires `beforeinstallprompt` once, early, so it is held from module load; Safari has no API, so the card explains the manual way.

/** The Chromium-only event. Not in lib.dom, so its shape is named here. */
interface BeforeInstallPromptEvent extends Event {
	prompt(): Promise<void>;
	readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: BeforeInstallPromptEvent | null = $state(null);
let installed = $state(false);

if (browser) {
	window.addEventListener('beforeinstallprompt', (event) => {
		// Keeping the event lets the offer live in Settings instead of a browser bar.
		event.preventDefault();
		deferred = event as BeforeInstallPromptEvent;
	});
	window.addEventListener('appinstalled', () => {
		installed = true;
		deferred = null;
	});
	installed = window.matchMedia('(display-mode: standalone)').matches;
}

/** How the install offer stands, as a rune the Settings card can read. */
export const install = {
	get state(): InstallState {
		return installStateFrom({ installed, hasPrompt: deferred !== null });
	},

	/** Raise the browser's own install prompt. Only meaningful while the state is `ready`. */
	async offer(): Promise<void> {
		const event = deferred;
		if (!event) return;

		await event.prompt();
		const { outcome } = await event.userChoice;
		// The event is single-use whichever way it went; a second prompt needs a new one.
		deferred = null;
		if (outcome === 'accepted') installed = true;
	}
};
