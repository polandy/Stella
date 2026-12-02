// A client-side navigation does not reload the shell, so the stamp is asked for and the list reloaded only when it differs (docs/dev/04 §4.9).

export interface PeopleFreshnessDeps {
	/** The stamp of the list the server would send now. */
	fetchStamp(): Promise<string>;
	/** Reload the shell's list. */
	reload(): Promise<void>;
}

/** What the check found: a stale list reloaded, a current one, or no answer to compare. */
export type Freshness = 'reloaded' | 'fresh' | 'unknown';

/** Reload the shell's list when it no longer matches `known`, the stamp it was sent with. */
export async function refreshPeopleIfChanged(
	deps: PeopleFreshnessDeps,
	known: string
): Promise<Freshness> {
	let current: string;
	try {
		current = await deps.fetchStamp();
	} catch {
		// Out of reach: the list on the device is the best there is, and offline reading says so.
		return 'unknown';
	}
	if (current === known) return 'fresh';
	await deps.reload();
	return 'reloaded';
}

/** Then asking would cost a request to learn nothing; told apart by identity, as a reload hands a new list. */
export function shellReloads(initial: unknown) {
	let lastSeen = initial;
	return {
		reloadedSinceLastLook(current: unknown): boolean {
			const reloaded = current !== lastSeen;
			lastSeen = current;
			return reloaded;
		}
	};
}
