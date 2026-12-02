import { eq } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { Viewer } from '../access/visibility';
import type { CircleNestingReads } from '../domain/circles/nesting';
import type * as schema from './schema';
import { circle } from './schema';

// Every circle's id and parent, hidden ones included, because a loop through a hidden circle is a loop all the same (ADR-125, ADR-126); ids only, nothing hidden reaches a screen.

export function createDrizzleCircleNestingReads(
	db: BunSQLiteDatabase<typeof schema>
): CircleNestingReads {
	return {
		async parentsInHouseholdOf(viewer: Viewer) {
			const rows = db
				.select({ id: circle.id, parentId: circle.parentCircleId })
				.from(circle)
				.where(eq(circle.householdId, viewer.householdId))
				.all();
			return new Map(rows.map((r) => [r.id, r.parentId]));
		}
	};
}
