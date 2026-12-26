// Installing Stella on a device, and what it can still show when the network is gone (docs/dev/02 §2.18).

export const pwa = {
	'pwa.name': 'Stella',
	'pwa.shortName': 'Stella',
	'pwa.description': 'Your family’s people, and how they belong together.',

	// The screen shown when a page was never opened on this device and cannot be fetched now.
	'pwa.offline.title': 'No connection',
	'pwa.offline.body':
		'Stella lives on your own network, so there is nothing to reach from here right now. Everyone you can see is still readable from inside the app, and so are the pages you have opened.',
	'pwa.offline.retry': 'Try again',
	// Shown over the app while the device has no connection and pages come off the cache.
	'pwa.offline.banner': 'Offline — showing what this device already had.',
	// The same line once the worker knows when the page on screen was kept (`copyAge`).
	'pwa.offline.bannerAsOf': (p: { when: string }) => `Offline — from this device, as of ${p.when}.`,
	'pwa.offline.keptToday': (p: { time: string }) => `today ${p.time}`,
	'pwa.offline.keptYesterday': (p: { time: string }) => `yesterday ${p.time}`,
	'pwa.offline.keptOn': (p: { date: string; time: string }) => `${p.date} ${p.time}`,
	// Shown instead while a login proxy in front of Stella asks for a new sign-in.
	'pwa.signIn.banner':
		'Your sign-in has run out. What you save stays on this device until you sign in again.',
	'pwa.signIn.action': 'Sign in again',

	// Settings → This device: the standing offer to install, never a prompt over the page.
	'pwa.install.heading': 'This device',
	'pwa.install.label': 'Install Stella',
	'pwa.install.hint':
		'Added to the home screen, Stella opens in its own window and keeps everyone you can see readable without a connection.',
	'pwa.install.action': 'Install',
	'pwa.install.installed': 'Stella is installed on this device.',
	// No prompt to raise: the hint names this browser's own menu path (src/lib/pwa/install-route.ts).
	'pwa.install.byHand.ios':
		'This browser has no install button. Tap Share, then Add to Home Screen.',
	'pwa.install.byHand.android':
		'This browser has no install button. Open the ⋮ menu and choose Add to Home screen.',
	'pwa.install.byHand.macSafari':
		'This browser has no install button. In the File menu, choose Add to Dock.',
	'pwa.install.byHand.other':
		'This browser has no install button. Look in its menu for Install or Add to Home Screen.'
};

/** The key set every translation of this area has to provide. */
export type PwaMessages = typeof pwa;
