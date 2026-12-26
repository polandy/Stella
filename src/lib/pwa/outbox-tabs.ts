// Which tabs of this browser are open, told by a Web Lock each holds while it lives (docs/dev/04 §4.11.2); without locks (plain http, an old browser) none is known.

const PREFIX = 'stella-outbox-tab:';

/** Hold `tab`'s lock until the tab closes; resolves once it is held. */
export function claimTab(locks: LockManager | undefined, tab: string): Promise<void> {
	if (!locks) return Promise.resolve();
	return new Promise((resolve, reject) => {
		locks
			.request(PREFIX + tab, () => {
				resolve();
				return new Promise<never>(() => {});
			})
			.catch(reject);
	});
}

/** The tabs open now. */
export async function openTabs(locks: LockManager | undefined): Promise<Set<string>> {
	const held = (await locks?.query())?.held ?? [];
	return new Set(
		held.flatMap(({ name }) => (name?.startsWith(PREFIX) ? [name.slice(PREFIX.length)] : []))
	);
}

/** Resolves once `tab` has closed. */
export async function tabClosed(locks: LockManager | undefined, tab: string): Promise<void> {
	await locks?.request(PREFIX + tab, () => {});
}
