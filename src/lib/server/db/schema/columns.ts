import { sql } from 'drizzle-orm';
import { text } from 'drizzle-orm/sqlite-core';

// Shared by every table file (docs/dev/03 §3.0): ULID ids, epoch-ms UTC timestamps, enums as `$type<>()` text since SQLite has none.

export const now = sql`(cast(strftime('%s','now') as integer) * 1000)`;

export type Visibility = 'shared' | 'private';

/** A virtual `MM-DD` column, so *On this day* (docs/dev/02 §2.12.1) finds a day and month in every year through a plain index. */
export function monthDayOf(name: string, source: string) {
	return text(name).generatedAlwaysAs(sql.raw(`substr(${source}, 6, 5)`), { mode: 'virtual' });
}
