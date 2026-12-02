import { and, eq } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { PrivateEntryReads } from '../domain/household/private-entries';
import type * as schema from './schema';
import { interaction, journalEntry, note } from './schema';

// Drizzle adapter for the PrivateEntryReads port: three `LIMIT 1` probes on the author's own rows, so no viewer scoping is needed.
export function createDrizzlePrivateEntryReads(
	db: BunSQLiteDatabase<typeof schema>
): PrivateEntryReads {
	return {
		async hasPrivateEntry(memberId) {
			const tables = [note, journalEntry, interaction] as const;
			return tables.some(
				(table) =>
					db
						.select({ id: table.id })
						.from(table)
						.where(and(eq(table.createdBy, memberId), eq(table.visibility, 'private')))
						.limit(1)
						.get() !== undefined
			);
		}
	};
}
