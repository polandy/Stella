import { and, eq } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { EntryOwnership } from '../domain/commands/photos';
import type * as schema from './schema';
import { journalEntry } from './schema';

// Drizzle adapter for the EntryOwnership port: whether the entry is still there and the asker's; ownership rather than visibility, since only an entry's author may add photos to it (docs/dev/02 §2.20).
export function createDrizzleEntryOwnership(db: BunSQLiteDatabase<typeof schema>): EntryOwnership {
	return {
		async ownsEntry(authorId, entryId) {
			const row = db
				.select({ id: journalEntry.id })
				.from(journalEntry)
				.where(and(eq(journalEntry.id, entryId), eq(journalEntry.createdBy, authorId)))
				.get();
			return row !== undefined;
		}
	};
}
