// Each member's own habit, kept by this browser; only the handed `Storage` slice is touched.

export type ListView = 'person' | 'occasion';

/** The tabs of the gift list: the two views of the ideas, then the stock (docs/dev/02 §2.25.17). */
export const GIFT_LIST_TABS = ['person', 'occasion', 'stock'] as const;

export type GiftListTab = (typeof GIFT_LIST_TABS)[number];

/** The view a link asked for (`/gifts?view=occasion`), or null for none or one unknown. */
export const listViewOf = (raw: string | null): ListView | null =>
	raw === 'person' || raw === 'occasion' ? raw : null;

/** Where a tab of the gift list is: the stock its own page, a view of the ideas `/gifts` opened on it. */
export const giftListPath = (tab: GiftListTab): string =>
	tab === 'stock' ? '/gifts/stock' : `/gifts?view=${tab}`;

/** The part of `localStorage` the preference needs. */
export type ViewStorage = Pick<Storage, 'getItem' | 'setItem'>;

export interface ListViewPreference {
	load(): ListView;
	save(view: ListView): void;
}

export function listViewPreference(storage: ViewStorage, userId: string): ListViewPreference {
	const key = `stella.gifts.listView.${userId}`;
	return {
		load() {
			try {
				return storage.getItem(key) === 'occasion' ? 'occasion' : 'person';
			} catch {
				// Storage can be blocked (private mode, a site setting); it stays by person.
				return 'person';
			}
		},
		save(view) {
			try {
				storage.setItem(key, view);
			} catch {
				// Not remembered, still applied for this visit.
			}
		}
	};
}
