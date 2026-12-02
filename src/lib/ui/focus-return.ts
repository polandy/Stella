// Where keyboard focus goes when its control disappears (WCAG 2.4.3, docs/dev/05 §5.7), instead of the page top.

/** One row of a list as it stands in the page, in reading order. */
export interface ListedRow {
	readonly key: string;
	/** On its way out — removed or answered a moment earlier — and so not a place to land. */
	readonly leaving: boolean;
}

/** The row to land on once `gone` left: the next one below, else the nearest above; null when none, answered with the list's heading. */
export function neighbourAfterLeaving(rows: readonly ListedRow[], gone: string): string | null {
	const at = rows.findIndex((r) => r.key === gone);
	if (at === -1) return null;
	const standing = (r: ListedRow) => !r.leaving;
	const next = rows.slice(at + 1).find(standing) ?? rows.slice(0, at).findLast(standing);
	return next?.key ?? null;
}

/** Owes focus back only when it was in the form and is now on the page; focus put elsewhere stays, and a form closed from elsewhere pulls nothing. */
export function owesFocusBack(state: {
	hadFocusInside: boolean;
	focusNow: 'page' | 'elsewhere';
}): boolean {
	return state.hadFocusInside && state.focusNow === 'page';
}

/** Where focus went when it left a field of an open form, as the form's `focusout` tells it. */
export type FocusDestination = 'inside' | 'nowhere' | 'page' | 'elsewhere';

/** Only a move to another control leaves the form; focus going nowhere or to `<body>` (SvelteKit's reset after a save) is the form going away. */
export function focusLeftForm(destination: FocusDestination): boolean {
	return destination === 'elsewhere';
}
