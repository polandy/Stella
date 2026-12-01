import { DEFAULT_VIEW_SWITCHES, type ViewSwitches } from '../view-switches';
import { FILTER_KEYS, type FilterKey } from './view-filters';

// A saved view names a Filter-menu state, how to look and not where; kept per device (docs/dev/02 §2.7).

/** One saved view, as it is kept. */
export interface SavedView {
	name: string;
	/** The kinds of line shown, in the order the Filter menu lists them. */
	filters: FilterKey[];
	switches: ViewSwitches;
}

/** The part of the explorer's state a view captures and restores. */
export interface ViewState {
	active: ReadonlySet<string>;
	switches: Readonly<ViewSwitches>;
}

const SWITCH_NAMES = Object.keys(DEFAULT_VIEW_SWITCHES) as (keyof ViewSwitches)[];

// Names are compared as a reader would: "Family" and "family " are one view.
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Saves the current state under `name`, replacing a same-named view in place; a blank name saves nothing. */
export function saveView(views: readonly SavedView[], name: string, state: ViewState): SavedView[] {
	const trimmed = name.trim();
	if (!trimmed) return views as SavedView[];
	const view: SavedView = {
		name: trimmed,
		filters: FILTER_KEYS.filter((key) => state.active.has(key)),
		switches: { ...state.switches }
	};
	const at = views.findIndex((v) => sameName(v.name, trimmed));
	if (at < 0) return [...views, view];
	return views.map((v, i) => (i === at ? view : v));
}

/** The view that saving under `name` would replace, so the menu can say so before it does. */
export function savedViewNamed(views: readonly SavedView[], name: string): SavedView | null {
	if (!name.trim()) return null;
	return views.find((v) => sameName(v.name, name)) ?? null;
}

/** The list without the view called `name`. */
export function removeView(views: readonly SavedView[], name: string): SavedView[] {
	return views.filter((v) => !sameName(v.name, name));
}

/** The saved view the map shows right now, if any — the menu ticks it. */
export function viewMatching(views: readonly SavedView[], state: ViewState): string | null {
	const shown = FILTER_KEYS.filter((key) => state.active.has(key));
	const match = views.find(
		(v) =>
			v.filters.length === shown.length &&
			v.filters.every((key, i) => key === shown[i]) &&
			SWITCH_NAMES.every((name) => v.switches[name] === state.switches[name])
	);
	return match?.name ?? null;
}

export function serializeSavedViews(views: readonly SavedView[]): string {
	return JSON.stringify(views);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

const isFilterKey = (value: unknown): value is FilterKey =>
	(FILTER_KEYS as readonly unknown[]).includes(value);

// One stored entry, or null if it names a filter or switch that no longer exists; a missing switch takes its default.
function parseEntry(entry: unknown): SavedView | null {
	if (!isRecord(entry)) return null;
	const { name, filters, switches } = entry;
	if (typeof name !== 'string' || !name.trim()) return null;
	if (!Array.isArray(filters) || !filters.every(isFilterKey)) return null;
	if (!isRecord(switches)) return null;
	const parsed: ViewSwitches = { ...DEFAULT_VIEW_SWITCHES };
	for (const [key, on] of Object.entries(switches)) {
		if (!(SWITCH_NAMES as string[]).includes(key) || typeof on !== 'boolean') return null;
		parsed[key as keyof ViewSwitches] = on;
	}
	return {
		name: name.trim(),
		filters: FILTER_KEYS.filter((key) => filters.includes(key)),
		switches: parsed
	};
}

/** The views in `stored`; anything unreadable reads as none, so a stale device never breaks the Filter menu. */
export function parseSavedViews(stored: string | null): SavedView[] {
	if (stored === null) return [];
	let raw: unknown;
	try {
		raw = JSON.parse(stored);
	} catch {
		return [];
	}
	if (!Array.isArray(raw)) return [];
	const views: SavedView[] = [];
	for (const entry of raw) {
		const view = parseEntry(entry);
		if (view && !views.some((v) => sameName(v.name, view.name))) views.push(view);
	}
	return views;
}
