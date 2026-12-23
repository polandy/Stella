import { recentlyOpened, type RecentlyOpened } from './recently-opened.js';

/** The browser's list; the storage is reached inside each call, as merely reading `localStorage` throws where a site is blocked. */
export function recentlyOpenedHere(userId: string): RecentlyOpened {
	return recentlyOpened(
		{
			getItem: (key) => localStorage.getItem(key),
			setItem: (key, value) => localStorage.setItem(key, value)
		},
		userId
	);
}
