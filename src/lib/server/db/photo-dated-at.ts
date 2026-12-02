import { sql, type SQL } from 'drizzle-orm';
import type { SQLiteColumn } from 'drizzle-orm/sqlite-core';

/** A photo's order in SQL: taken-at when EXIF said so, else added; the same rule as `datedAt` (`src/lib/media/taken-at.ts`), offsets read as `takenAtMs` does, held together by its test. */
export function photoDatedAt(columns: {
	takenAt: SQLiteColumn;
	createdAt: SQLiteColumn;
}): SQL<number> {
	return sql<number>`coalesce(CAST(strftime('%s', ${columns.takenAt}) AS INTEGER) * 1000, ${columns.createdAt})`;
}
