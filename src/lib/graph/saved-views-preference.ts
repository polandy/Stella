import type { PreferenceStorage } from './density-preference';
import { parseSavedViews, serializeSavedViews, type SavedView } from './model/saved-views';

// Keeps saved views per device; what an entry means is decided in `model/saved-views.ts`.

const KEY = 'stella.graph.savedViews';

export interface SavedViewsPreference {
	load(): SavedView[];
	save(views: readonly SavedView[]): void;
}

export function savedViewsPreference(storage: PreferenceStorage): SavedViewsPreference {
	return {
		load() {
			try {
				return parseSavedViews(storage.getItem(KEY));
			} catch {
				// Storage can be blocked (private mode, a site setting); there are no views then.
				return [];
			}
		},
		save(views) {
			try {
				storage.setItem(KEY, serializeSavedViews(views));
			} catch {
				// Not remembered, still offered for this visit.
			}
		}
	};
}
