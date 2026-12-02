// As an answered row closes the list gives its height back to the scroll offset, so the next row does not land under a finger heading for *Decline*.

/** As much of an element as this needs: enough to ask whether it scrolls, and what is above it. */
export interface Scrollable {
	scrollHeight: number;
	clientHeight: number;
	parentElement: Scrollable | null;
}

/** The scroll offset after `given` pixels left above; clamped, as a list at the top has nothing to give back and a shorter list may not reach the old offset. */
export const placeAfter = (scrollTop: number, given: number, room: number): number =>
	Math.max(0, Math.min(room, scrollTop - given));

/** The element this node scrolls inside, or `null`; asked at runtime, as a class name would break when the scroller moves again. */
export function scrollingAncestor<T extends Scrollable & { parentElement: T | null }>(
	node: T | null
): T | null {
	let walk = node?.parentElement ?? null;
	while (walk && walk.scrollHeight <= walk.clientHeight) walk = walk.parentElement;
	return walk;
}
