// Per member on this device (docs/dev/02 §2.25.8), only through the handed `Storage` slice.

/** The part of `localStorage` the preference needs. */
export type PreferenceStorage = Pick<Storage, 'getItem' | 'setItem'>;

export interface WaitingPreference {
	load(): boolean;
	save(show: boolean): void;
}

export function waitingPreference(storage: PreferenceStorage, userId: string): WaitingPreference {
	const key = `stella.gifts.showWaiting.${userId}`;
	return {
		load() {
			try {
				return storage.getItem(key) === 'show';
			} catch {
				// Storage can be blocked (private mode, a site setting); they stay hidden.
				return false;
			}
		},
		save(show) {
			try {
				storage.setItem(key, show ? 'show' : 'hide');
			} catch {
				// Not remembered, still applied for this visit.
			}
		}
	};
}
