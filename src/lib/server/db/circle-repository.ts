import { and, asc, eq, inArray } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { circleNameKey } from '../../circles/name-key';
import { circleColumnsVisibleTo } from '../access/query-scoping';
import type { Remover, Viewer } from '../access/visibility';
import type { ActivityOf } from '../domain/activity/activity';
import type {
	Circle,
	CircleDetails,
	CircleRepository,
	NewCircle,
	NewMembership,
	RoleRename
} from '../domain/circles/circles';
import { circleColumns, toCircle } from './circle-columns';
import { deleteDeletableCircle, readCircleDeletion } from './circle-deletion';
import type * as schema from './schema';
import { circle, circleMembership, photo } from './schema';

// Drizzle adapter for the CircleRepository port. A circle's writes and one-circle reads, scoped by `circleColumnsVisibleTo` (docs/dev/03 §3.7); the lists are `circle-directory-reads.ts` and `circle-membership-reads.ts`, deletion is `circle-deletion.ts`.

export function createDrizzleCircleRepository(
	db: BunSQLiteDatabase<typeof schema>
): CircleRepository {
	return {
		async insert(c: NewCircle) {
			db.insert(circle)
				.values({
					id: c.id,
					householdId: c.householdId,
					createdBy: c.createdBy,
					visibility: c.visibility,
					name: c.name,
					description: c.description,
					kind: c.kind,
					color: c.color,
					parentCircleId: c.parentCircleId,
					startDate: c.startDate,
					endDate: c.endDate,
					createdAt: c.createdAt,
					updatedAt: c.updatedAt
				})
				.run();
		},

		// Compared here, not in SQL: SQLite's `lower()` folds only ASCII and would miss *Ärzte*.
		async findByNameVisibleTo(viewer: Viewer, name: string): Promise<Circle | null> {
			const key = circleNameKey(name);
			const named = db
				.select(circleColumns)
				.from(circle)
				.where(circleColumnsVisibleTo(viewer, circle))
				.orderBy(asc(circle.createdAt), asc(circle.id))
				.all()
				.filter((row) => circleNameKey(row.name) === key);
			const row = named.find((candidate) => candidate.name === name.trim()) ?? named[0];
			return row ? toCircle(row) : null;
		},

		async getVisibleTo(viewer: Viewer, circleId: string): Promise<Circle | null> {
			const row = db
				.select(circleColumns)
				.from(circle)
				.where(and(eq(circle.id, circleId), circleColumnsVisibleTo(viewer, circle)))
				.get();
			return row ? toCircle(row) : null;
		},

		async addMemberships(memberships: readonly NewMembership[]): Promise<void> {
			if (memberships.length === 0) return;
			db.transaction((tx) => {
				for (const m of memberships) {
					const existing = tx
						.select({ id: circleMembership.id })
						.from(circleMembership)
						.where(
							and(
								eq(circleMembership.circleId, m.circleId),
								eq(circleMembership.contactId, m.contactId)
							)
						)
						.get();
					if (existing) continue;
					tx.insert(circleMembership)
						.values({
							id: m.id,
							circleId: m.circleId,
							contactId: m.contactId,
							role: m.role,
							createdBy: m.createdBy,
							createdAt: m.createdAt,
							updatedAt: m.updatedAt
						})
						.run();
				}
			});
		},

		async removeMembership(circleId: string, contactId: string) {
			db.delete(circleMembership)
				.where(
					and(eq(circleMembership.circleId, circleId), eq(circleMembership.contactId, contactId))
				)
				.run();
		},

		async setRoles(
			circleId: string,
			contactIds: readonly string[],
			role: string | null,
			updatedAt: number
		) {
			if (contactIds.length === 0) return;
			db.update(circleMembership)
				.set({ role, updatedAt })
				.where(
					and(
						eq(circleMembership.circleId, circleId),
						inArray(circleMembership.contactId, [...contactIds])
					)
				)
				.run();
		},

		// Scoped by the visibility rule in the write itself; the Bun driver types `run()` as void, so the changed row is counted through `returning()`.
		async update(viewer: Viewer, circleId: string, details: CircleDetails, updatedAt: number) {
			const changed = db
				.update(circle)
				.set({ ...details, updatedAt })
				.where(and(eq(circle.id, circleId), circleColumnsVisibleTo(viewer, circle)))
				.returning({ id: circle.id })
				.all();
			return changed.length > 0;
		},

		// Scoped like `update`: the move itself is checked by `planCircleMove` before it is asked for.
		async setParent(viewer: Viewer, circleId: string, parentId: string | null, updatedAt: number) {
			const changed = db
				.update(circle)
				.set({ parentCircleId: parentId, updatedAt })
				.where(and(eq(circle.id, circleId), circleColumnsVisibleTo(viewer, circle)))
				.returning({ id: circle.id })
				.all();
			return changed.length > 0;
		},

		async readDeletion(remover: Remover, circleId: string) {
			return readCircleDeletion(db, remover, circleId);
		},

		async deleteDeletable(remover: Remover, circleId: string, audit: ActivityOf<'circle.deleted'>) {
			return deleteDeletableCircle(db, remover, circleId, audit);
		},

		// A role lives on memberships and on the circle's `photo` rows; one transaction keeps its people and its banner under one name.
		async renameRole(change: RoleRename) {
			db.transaction((tx) => {
				if (change.contactIds.length > 0) {
					tx.update(circleMembership)
						.set({ role: change.role, updatedAt: change.updatedAt })
						.where(
							and(
								eq(circleMembership.circleId, change.circleId),
								inArray(circleMembership.contactId, [...change.contactIds])
							)
						)
						.run();
				}
				if (change.photoIds.length > 0) {
					tx.update(photo)
						.set({ circleRole: change.role })
						.where(
							and(eq(photo.circleId, change.circleId), inArray(photo.id, [...change.photoIds]))
						)
						.run();
				}
			});
		}
	};
}
