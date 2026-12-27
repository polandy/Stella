import { and, asc, eq, inArray, isNull, notInArray, sql } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { circleColumnsVisibleTo } from '../access/query-scoping';
import type { OwnRowStore } from '../domain/change-sets/own-inverses';
import type * as schema from './schema';
import { resolveCircleColor, resolveCircleKind } from '../domain/circles/circle-details';
import { activityIdea, circle, contact, journalEntry, journalImmichPhoto, photo } from './schema';

// The rows taking a change set back reads and writes beside the repositories (docs/dev/02 §2.28.5).

const photoColumns = {
	id: photo.id,
	householdId: photo.householdId,
	contactId: photo.contactId,
	createdBy: photo.createdBy,
	visibility: photo.visibility,
	filePath: photo.filePath,
	thumbPath: photo.thumbPath,
	viewPath: photo.viewPath,
	mime: photo.mime,
	width: photo.width,
	height: photo.height,
	sizeBytes: photo.sizeBytes,
	caption: photo.caption,
	takenAt: photo.takenAt,
	pinnedAt: photo.pinnedAt,
	createdAt: photo.createdAt
};

export function createDrizzleOwnRowStore(db: BunSQLiteDatabase<typeof schema>): OwnRowStore {
	return {
		async circleRow(viewer, circleId) {
			const row = db
				.select({
					name: circle.name,
					description: circle.description,
					kind: circle.kind,
					color: circle.color,
					startDate: circle.startDate,
					endDate: circle.endDate,
					updatedAt: circle.updatedAt
				})
				.from(circle)
				.where(and(eq(circle.id, circleId), circleColumnsVisibleTo(viewer, circle)))
				.get();
			if (!row) return null;
			const { kind, color } = row;
			return { ...row, kind: resolveCircleKind(kind), color: resolveCircleColor(color) };
		},

		async deleteUnusedCircle(viewer, circleId) {
			return db.transaction((tx) => {
				const own = and(
					eq(circle.id, circleId),
					eq(circle.createdBy, viewer.id),
					circleColumnsVisibleTo(viewer, circle)
				);
				if (!tx.select({ id: circle.id }).from(circle).where(own).get()) return false;
				// Read off the schema, so a table added later counts without being listed here.
				const hanging = tx.all<{ table: string; column: string }>(
					sql`SELECT m.name AS "table", f."from" AS "column" FROM sqlite_master AS m, pragma_foreign_key_list(m.name) AS f WHERE m.type = 'table' AND f."table" = 'circle'`
				);
				// photo.circle_id has no foreign key, so the schema read misses it.
				if (tx.select({ id: photo.id }).from(photo).where(eq(photo.circleId, circleId)).get())
					return false;
				const isUsed = hanging.some(
					({ table, column }) =>
						tx.all(
							sql`SELECT 1 FROM ${sql.identifier(table)} WHERE ${sql.identifier(column)} = ${circleId} LIMIT 1`
						).length > 0
				);
				if (isUsed) return false;
				tx.delete(circle).where(own).run();
				return true;
			});
		},

		async momentPlanIds(entryId) {
			return db
				.select({ id: activityIdea.id })
				.from(activityIdea)
				.where(eq(activityIdea.momentId, entryId))
				.all()
				.map((row) => row.id);
		},

		async relinkMoment(entryId, planIds) {
			db.update(activityIdea)
				.set({ momentId: entryId })
				.where(and(inArray(activityIdea.id, [...planIds]), isNull(activityIdea.momentId)))
				.run();
		},

		async unlinkMoment(entryId, exceptPlanIds) {
			db.update(activityIdea)
				.set({ momentId: null })
				.where(
					and(eq(activityIdea.momentId, entryId), notInArray(activityIdea.id, [...exceptPlanIds]))
				)
				.run();
		},

		async ownMomentsOn(viewer, entryDate, visibility) {
			return db
				.select({ id: journalEntry.id, contactId: journalEntry.contactId })
				.from(journalEntry)
				.innerJoin(contact, eq(journalEntry.contactId, contact.id))
				.where(
					and(
						eq(journalEntry.createdBy, viewer.id),
						eq(contact.householdId, viewer.householdId),
						eq(journalEntry.entryDate, entryDate),
						eq(journalEntry.visibility, visibility)
					)
				)
				.all();
		},

		async picturesOf(entryId) {
			return {
				photos: db
					.select(photoColumns)
					.from(photo)
					.where(eq(photo.journalEntryId, entryId))
					.orderBy(asc(photo.createdAt), asc(photo.id))
					.all(),
				immich: db
					.select({ assetId: journalImmichPhoto.assetId, addedAt: journalImmichPhoto.addedAt })
					.from(journalImmichPhoto)
					.where(eq(journalImmichPhoto.journalEntryId, entryId))
					.all()
			};
		},

		async setPictures(entryId, { photos, immich }) {
			db.transaction((tx) => {
				const ids = photos.map((one) => one.id);
				tx.delete(photo)
					.where(and(eq(photo.journalEntryId, entryId), notInArray(photo.id, ids)))
					.run();
				const rows = photos.map((one) => ({ ...one, journalEntryId: entryId }));
				if (rows.length > 0) tx.insert(photo).values(rows).onConflictDoNothing().run();
				tx.delete(journalImmichPhoto).where(eq(journalImmichPhoto.journalEntryId, entryId)).run();
				const links = immich.map((one) => ({ ...one, journalEntryId: entryId }));
				if (links.length > 0) tx.insert(journalImmichPhoto).values(links).run();
			});
		}
	};
}
