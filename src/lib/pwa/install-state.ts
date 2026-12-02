/** How the install offer stands on this device. */
export type InstallState =
	/** Already running from a home screen — there is nothing to offer. */
	| 'installed'
	/** The browser has handed us a prompt we can raise on demand. */
	| 'ready'
	/** No prompt to raise: Safari, or a browser that has decided against offering one. */
	| 'unavailable';

/** What a device can tell us about itself. */
export interface InstallSignals {
	/** Whether Stella is already running as an installed app. */
	installed: boolean;
	/** Whether a `beforeinstallprompt` event is being held for us. */
	hasPrompt: boolean;
}

/** Being installed wins: a browser may still hold a prompt for an installed app. */
export function installStateFrom({ installed, hasPrompt }: InstallSignals): InstallState {
	if (installed) return 'installed';
	return hasPrompt ? 'ready' : 'unavailable';
}
