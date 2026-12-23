import { and, eq, lt } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { InverseKeeper } from '../domain/change-sets/change-sets';
import type { ChangeSet, ChangeSetRepository } from '../domain/change-sets/store';
import type * as schema from './schema';
import { changeSet } from './schema';

const one = (householdId: string, id: string) =>
	and(eq(changeSet.householdId, householdId), eq(changeSet.id, id));

/** Drizzle adapter for the ChangeSetRepository port; the primary key is the claim. */
export function createDrizzleChangeSetRepository(
	db: BunSQLiteDatabase<typeof schema>
): ChangeSetRepository {
	return {
		async insert(row): Promise<boolean> {
			const taken = db
				.insert(changeSet)
				.values({ ...row, inverse: JSON.stringify(row.inverse) })
				.onConflictDoNothing()
				.returning({ id: changeSet.id })
				.all();
			return taken.length > 0;
		},

		async find(householdId, id): Promise<ChangeSet | null> {
			const row = db.select().from(changeSet).where(one(householdId, id)).get();
			return row ? { ...row, inverse: JSON.parse(row.inverse) } : null;
		},

		async markUndone(householdId, id, at): Promise<void> {
			db.update(changeSet).set({ undoneAt: at }).where(one(householdId, id)).run();
		},

		async pruneBefore(at): Promise<number> {
			return db
				.delete(changeSet)
				.where(lt(changeSet.createdAt, at))
				.returning({ id: changeSet.id })
				.all().length;
		}
	};
}

/** Drizzle adapter for the InverseKeeper port. */
export function createDrizzleInverseKeeper(db: BunSQLiteDatabase<typeof schema>): InverseKeeper {
	return {
		async keepInverse(householdId, id, inverse): Promise<void> {
			db.update(changeSet)
				.set({ inverse: JSON.stringify(inverse) })
				.where(one(householdId, id))
				.run();
		}
	};
}
