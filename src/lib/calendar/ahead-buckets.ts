// The sections of /coming (docs/dev/design/screens/coming-up.md).

import { KIND_ORDER, type AheadItem } from './this-week';

/** A section of the list, by how pressing it is. */
export type Bucket = 'overdue' | 'today' | 'week' | 'month' | 'later' | 'noDay';

const ORDER: readonly Bucket[] = ['overdue', 'today', 'week', 'month', 'later', 'noDay'];

function bucketOf(days: number | null, daysLeftInMonth: number): Bucket {
	if (days === null) return 'noDay';
	if (days < 0) return 'overdue';
	if (days === 0) return 'today';
	if (days <= 7) return 'week';
	return days <= daysLeftInMonth ? 'month' : 'later';
}

/** The non-empty sections in order, each sorted by day, then kind, then input order. */
export function aheadBuckets<T>(
	items: readonly AheadItem<T>[],
	daysLeftInMonth: number
): { bucket: Bucket; items: AheadItem<T>[] }[] {
	return ORDER.map((bucket) => {
		const inside = items.filter((item) => bucketOf(item.days, daysLeftInMonth) === bucket);
		if (bucket !== 'noDay') {
			inside.sort((a, b) => a.days! - b.days! || KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
		}
		return { bucket, items: inside };
	}).filter((section) => section.items.length > 0);
}
