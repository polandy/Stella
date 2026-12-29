// Which tabs of this browser are open, told by a Web Lock each holds while it lives (docs/dev/04 §4.11.2); without locks (plain http, an old browser) none is known.

/** The part of the browser's `LockManager` in use. */
export interface TabLocks {
	request(name: string, whileHeld: () => Promise<unknown> | void): Promise<unknown>;
	query(): Promise<{ held?: { name?: string }[] }>;
}

const PREFIX = 'stella-outbox-tab:';

/** Hold `tab`'s lock until the tab closes; resolves once it is held. */
export function claimTab(locks: TabLocks | undefined, tab: string): Promise<void> {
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
export async function openTabs(locks: TabLocks | undefined): Promise<Set<string>> {
	const held = (await locks?.query())?.held ?? [];
	return new Set(
		held.flatMap(({ name }) => (name?.startsWith(PREFIX) ? [name.slice(PREFIX.length)] : []))
	);
}

/** Resolves once `tab` has closed. */
export async function tabClosed(locks: TabLocks | undefined, tab: string): Promise<void> {
	await locks?.request(PREFIX + tab, () => {});
}

/** Tells the tabs open now, claiming `tab` the first time; it alone is known if the browser refuses its locks. */
export function tabPresence(tab: string, failed: (error: unknown) => void) {
	let claimed: Promise<void> | null = null;
	return async (locks: TabLocks | undefined): Promise<Set<string>> => {
		try {
			await (claimed ??= claimTab(locks, tab));
			return (await openTabs(locks)).add(tab);
		} catch (error) {
			failed(error);
			return new Set([tab]);
		}
	};
}
