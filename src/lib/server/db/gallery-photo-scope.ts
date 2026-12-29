import { and, sql } from 'drizzle-orm';
import { photo } from './schema';

// A photo of no journal entry, no circle, no stock item and framing nothing (docs/dev/02 §2.14); each test's unary `+` keeps SQLite off that column's index, which would read the whole gallery instead of a narrower one.
export function isGalleryPhoto() {
	return and(
		sql`+${photo.journalEntryId} IS NULL`,
		sql`+${photo.framingOf} IS NULL`,
		sql`+${photo.circleId} IS NULL`,
		sql`+${photo.giftStockItemId} IS NULL`
	);
}
