import {
	densityPreference,
	type DensityPreference,
	type PreferenceStorage
} from '#lib/graph/density-preference.js';
import { startingDensity } from '#lib/graph/layout/density.js';
import type { KeptPreferences } from '#lib/graph/explorer-state.js';
import {
	savedViewsPreference,
	type SavedViewsPreference
} from '#lib/graph/saved-views-preference.js';
import { treeOrderPreference, type TreeOrderPreference } from '#lib/graph/tree-order-preference.js';
import { viewSwitchPreference, type ViewSwitchPreference } from '#lib/graph/view-switches.js';

/** Where the explorer keeps each habit; one is missing when storage refused it. */
export interface PreferenceStores {
	switches?: ViewSwitchPreference;
	density?: DensityPreference;
	views?: SavedViewsPreference;
	/** Read per centre person once the map knows its centre, so it carries no `kept` value. */
	treeOrders?: TreeOrderPreference;
}

// The habits this browser keeps (docs/dev/05 §5.8), never a position; `storage` is a getter since reading a blocked `localStorage` throws, and the defaults then stand.
export function loadKeptPreferences(
	storage: () => PreferenceStorage,
	screenWidth: number = Infinity
): {
	stores: PreferenceStores;
	kept: KeptPreferences;
} {
	const stores: PreferenceStores = {};
	const kept: KeptPreferences = {};
	try {
		stores.switches = viewSwitchPreference(storage());
		kept.switches = stores.switches.load();
		stores.density = densityPreference(storage(), startingDensity(screenWidth));
		kept.density = stores.density.load();
		stores.views = savedViewsPreference(storage());
		kept.savedViews = stores.views.load();
		stores.treeOrders = treeOrderPreference(storage());
	} catch {
		// Storage can be blocked; the defaults stand.
	}
	return { stores, kept };
}
