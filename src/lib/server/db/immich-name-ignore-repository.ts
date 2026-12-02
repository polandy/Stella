import { and, eq } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { Viewer } from '../access/visibility';
import type { ImmichNameIgnore, ImmichNameIgnoreRepository } from '../domain/immich/name-ignores';
import type * as schema from './schema';
import { immichNameIgnore } from './schema';

// Drizzle adapter for the ImmichNameIgnoreRepository port: no contact to check, so held to the viewer's household (docs/dev/03 §3.7); a face ignored twice keeps its first record.
export function createDrizzleImmichNameIgnoreRepository(
	db: BunSQLiteDatabase<typeof schema>
): ImmichNameIgnoreRepository {
	return {
		async listForHousehold(viewer: Viewer): Promise<ImmichNameIgnore[]> {
			return db
				.select({
					householdId: immichNameIgnore.householdId,
					immichPersonId: immichNameIgnore.immichPersonId,
					ignoredBy: immichNameIgnore.ignoredBy,
					ignoredAt: immichNameIgnore.ignoredAt
				})
				.from(immichNameIgnore)
				.where(eq(immichNameIgnore.householdId, viewer.householdId))
				.orderBy(immichNameIgnore.ignoredAt, immichNameIgnore.immichPersonId)
				.all();
		},

		async save(ignore: ImmichNameIgnore): Promise<void> {
			db.insert(immichNameIgnore).values(ignore).onConflictDoNothing().run();
		},

		async remove(viewer: Viewer, immichPersonId: string): Promise<boolean> {
			const removed = db
				.delete(immichNameIgnore)
				.where(
					and(
						eq(immichNameIgnore.householdId, viewer.householdId),
						eq(immichNameIgnore.immichPersonId, immichPersonId)
					)
				)
				.returning({ immichPersonId: immichNameIgnore.immichPersonId })
				.all();
			return removed.length > 0;
		}
	};
}
