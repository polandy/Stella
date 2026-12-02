import { noteViewed } from './recent';

// Per member and device, through the handed `Storage` slice (meaning in `recent.ts`); a preference, not a record, so losing it breaks nothing.

/** The part of `localStorage` the list needs. */
export type PreferenceStorage = Pick<Storage, 'getItem' | 'setItem'>;

export interface OpenedHere {
	load(): string[];
	note(contactId: string): void;
}

export function openedHere(storage: PreferenceStorage, memberId: string): OpenedHere {
	const key = `stella.opened.${memberId}`;
	function load(): string[] {
		try {
			const stored: unknown = JSON.parse(storage.getItem(key) ?? '[]');
			return Array.isArray(stored) ? stored.filter((id) => typeof id === 'string') : [];
		} catch {
			// Blocked or unreadable storage: the sheet falls back on the last touched.
			return [];
		}
	}
	return {
		load,
		note(contactId) {
			try {
				storage.setItem(key, JSON.stringify(noteViewed(load(), contactId)));
			} catch {
				// Not remembered; the sheet still offers the last touched.
			}
		}
	};
}

/** Reached only when asked: touching it can throw where site data is blocked, which must land inside the guards above. */
export const deviceStorage: PreferenceStorage = {
	getItem: (key) => localStorage.getItem(key),
	setItem: (key, value) => localStorage.setItem(key, value)
};
