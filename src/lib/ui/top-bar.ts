// The phone's top bar slides away on scroll down and returns on scroll up (docs/dev/05 §5.4).

/** Where the bar stands, and how far the reader has scrolled since the direction last changed. */
export interface TopBarState {
	hidden: boolean;
	/** The last scroll position seen. */
	y: number;
	/** Signed distance scrolled in the current direction: positive is down. */
	travel: number;
}

/** How far the reader scrolls in one direction before the bar follows — a nudge is not a scroll. */
export const TOP_BAR_TRAVEL_PX = 24;

/** A page opens with its bar showing. */
export const SHOWN_TOP_BAR: TopBarState = { hidden: false, y: 0, travel: 0 };

/** Always shown near the top (overscroll included); near the bottom it stays as is, since hiding it pulls the scroll back and would loop. */
export function followScroll(
	state: TopBarState,
	y: number,
	barHeight: number,
	maxY: number
): TopBarState {
	const step = y - state.y;
	const sameDirection = Math.sign(step) === Math.sign(state.travel);
	const travel = sameDirection ? state.travel + step : step;

	let hidden = state.hidden;
	if (y <= barHeight) hidden = false;
	else if (y >= maxY - barHeight) {
		// Near the bottom: leave it as it stands (see above).
	} else if (travel >= TOP_BAR_TRAVEL_PX) hidden = true;
	else if (travel <= -TOP_BAR_TRAVEL_PX) hidden = false;

	return { hidden, y, travel };
}

/** Not on the add page itself, where it would only reload the form (docs/dev/05 §5.4). */
export function offersAddPerson(routeId: string | null): boolean {
	return routeId !== '/(app)/contacts/new';
}
