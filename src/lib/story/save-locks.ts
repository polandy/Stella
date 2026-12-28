// Tells a save still running from one its page or tab did not live to finish, by a Web Lock held for as long as it runs (docs/dev/02 §2.20).

/** The part of the browser's `LockManager` in use. */
export interface SaveLocks {
	request<T>(
		name: string,
		options: { signal?: AbortSignal },
		whileHeld: () => T | Promise<T>
	): Promise<T>;
}

/** Runs `save` under the lock `name`; without locks (plain http, an old browser) just runs it. */
export async function whileSaving<T>(
	locks: SaveLocks | undefined,
	name: string,
	save: () => Promise<T>
): Promise<T> {
	let isRunning = false;
	try {
		if (locks)
			return await locks.request(name, {}, () => {
				isRunning = true;
				return save();
			});
	} catch (error) {
		// Refused before it was held, the lock must not cost the save.
		if (isRunning) throw error;
	}
	return save();
}

/** Calls `onOver` once the save `name` no longer runs, here or in another tab, unless `signal` is aborted first; at once where no lock can tell. */
export async function whenSaveIsOver(
	locks: SaveLocks | undefined,
	name: string,
	signal: AbortSignal,
	onOver: () => void
): Promise<void> {
	try {
		await locks?.request(name, { signal }, () => {});
	} catch (error) {
		if (!signal.aborted) console.error('Could not wait for a save:', error);
	}
	if (!signal.aborted) onOver();
}
