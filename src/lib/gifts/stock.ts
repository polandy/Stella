// The gift stock's limits and what its list derives (docs/dev/02 §2.25.17); pure, shared by the form, the payload and the use-case.

/** The most pieces one stock item holds. */
export const STOCK_MAX_COUNT = 99;

/** The oldest age a box may name. */
export const STOCK_MAX_AGE = 150;

/** The most characters an item's description holds, typed or looked up. */
export const STOCK_DESCRIPTION_MAX = 600;

/** A description as kept: trimmed, null when blank; a posted form's CRLF counts as one character. */
export const descriptionText = (raw: string | null): string | null =>
	raw?.replace(/\r\n?/g, '\n').trim() || null;

/** An item saved by its code alone, waiting for a name. */
export const withoutName = (item: { title: string; ean: string | null }): boolean =>
	item.ean !== null && item.title === item.ean;

/** The one day a stock card shows: the purchase day, else the day the item was captured. */
export const cardDay = (item: {
	boughtOn: string | null;
	addedOn: string;
}): { kind: 'bought' | 'added'; day: string } =>
	item.boughtOn ? { kind: 'bought', day: item.boughtOn } : { kind: 'added', day: item.addedOn };

/** A whole number as a form posted it: null when blank, `invalid` for anything else. */
export function wholeFromForm(raw: string | null | undefined): number | null | 'invalid' {
	const typed = (raw ?? '').trim();
	if (typed === '') return null;
	return /^\d{1,3}$/.test(typed) ? Number(typed) : 'invalid';
}

/** As much of an item as the list sorts by. */
export interface ShelvedItem {
	storedAt: string | null;
	free: number;
	usedUp: boolean;
}

/** The places the add form offers: where stock waits first, then where bought gifts wait; each once. */
export function stockPlaces(
	stock: readonly ShelvedItem[],
	giftPlaces: readonly string[]
): string[] {
	const places = [
		...stock.flatMap((item) => (item.storedAt ? [item.storedAt] : [])),
		...giftPlaces
	];
	return [...new Set(places)];
}

/** The places the list filters by, in the list's order; none unless there are two to choose between. */
export function placeFilter(items: readonly ShelvedItem[]): string[] {
	const places = [
		...new Set(items.flatMap((item) => (!item.usedUp && item.storedAt ? [item.storedAt] : [])))
	];
	return places.length >= 2 ? places : [];
}

/** The list as shown: the boxes still in use, and the used-up ones folded under *Given away*; only those at `place` when one is chosen. */
export function shelves<T extends ShelvedItem>(
	items: readonly T[],
	place: string | null
): { open: T[]; givenAway: T[] } {
	const here = place === null ? items : items.filter((item) => item.storedAt === place);
	return {
		open: here.filter((item) => !item.usedUp),
		givenAway: here.filter((item) => item.usedUp)
	};
}

/** How many items still hold a piece for nobody yet: the Stock tab's number. */
export const withSomethingFree = (items: readonly ShelvedItem[]): number =>
	items.filter((item) => item.free > 0).length;
