// The people each member opened last, kept by this browser (docs/dev/02 §2.9); only the handed `Storage` slice is touched.

/** The part of `localStorage` the list needs. */
export type RecentStorage = Pick<Storage, 'getItem' | 'setItem'>;

export interface RecentlyOpened {
	/** Contact ids, newest first. */
	read(): string[];
	opened(contactId: string): void;
}

const KEPT = 5;

const isIdList = (value: unknown): value is string[] =>
	Array.isArray(value) && value.every((id) => typeof id === 'string');

export function recentlyOpened(storage: RecentStorage, userId: string): RecentlyOpened {
	const key = `stella:recent-people:${userId}`;
	const read = (): string[] => {
		try {
			const stored: unknown = JSON.parse(storage.getItem(key) ?? '[]');
			return isIdList(stored) ? stored : [];
		} catch {
			// Blocked storage (private mode, a site setting) or a value that is not JSON.
			return [];
		}
	};
	return {
		read,
		opened(contactId) {
			const ids = [contactId, ...read().filter((id) => id !== contactId)].slice(0, KEPT);
			try {
				storage.setItem(key, JSON.stringify(ids));
			} catch {
				// Not remembered.
			}
		}
	};
}
