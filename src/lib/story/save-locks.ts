// Tells a save still running from one that was cut off, by a Web Lock held while it runs (docs/dev/02 §2.20).

/** The part of the browser's `LockManager` in use. */
export interface SaveLocks {
	request<T>(
		name: string,
		options: { signal?: AbortSignal },
		whileHeld: () => T | Promise<T>
	): Promise<T>;
}

/** The saves this page is running, which it knows without any lock. */
const running = new Map<string, Promise<unknown>>();

/** Runs `save` so that `whenSaveIsOver` waits for it, under the lock `name` where there are locks. */
export function whileSaving<T>(
	locks: SaveLocks | undefined,
	name: string,
	save: () => Promise<T>
): Promise<T> {
	const saved = underLock(locks, name, save);
	const over = saved.then(
		() => {},
		() => {}
	);
	running.set(name, over);
	void over.then(() => running.delete(name));
	return saved;
}

async function underLock<T>(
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

/** Calls `onOver` once the save `name` no longer runs, here or in another tab, unless `signal` is aborted first; without locks another tab's counts as over. */
export async function whenSaveIsOver(
	locks: SaveLocks | undefined,
	name: string,
	signal: AbortSignal,
	onOver: () => void
): Promise<void> {
	await running.get(name);
	try {
		await locks?.request(name, { signal }, () => {});
	} catch (error) {
		if (!signal.aborted) console.error('Could not wait for a save:', error);
	}
	if (!signal.aborted) onOver();
}
