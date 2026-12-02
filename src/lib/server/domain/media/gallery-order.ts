import { datedAt } from '../../../media/taken-at';

// One rule for every list: pinned first, latest pin leading, then newest by taken-or-added date, ties by date and id (docs/dev/02 §2.14).

/** What the order is decided on. */
export interface Orderable {
	id: string;
	createdAt: number;
	/** When it was taken, as its EXIF said (`image/taken-at`); null when unknown. */
	takenAt: string | null;
	/** When the photo was pinned as a favourite (epoch ms); null when it is not. */
	pinnedAt: number | null;
}

/** A new array of `photos` in the order they are shown; the input is left alone. */
export function orderGallery<T extends Orderable>(photos: readonly T[]): T[] {
	return [...photos].sort((a, b) => byPin(a, b) || datedAt(b) - datedAt(a) || byIdDescending(a, b));
}

/** Any pin outranks no pin; among pins the later one wins; two unpinned photos are level. */
function byPin(a: Orderable, b: Orderable): number {
	if (a.pinnedAt === null) return b.pinnedAt === null ? 0 : 1;
	if (b.pinnedAt === null) return -1;
	return b.pinnedAt - a.pinnedAt;
}

const byIdDescending = (a: Orderable, b: Orderable): number =>
	a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
