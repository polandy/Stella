import { and, eq } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { contactVisibleTo } from '../access/query-scoping';
import type { Viewer } from '../access/visibility';
import { activityEntry } from '../domain/activity/activity';
import type { PersonValueStore } from '../domain/change-sets/change-inverses';
import type * as schema from './schema';
import { activityLog, contact as contactTable } from './schema';

const personValues = {
	displayName: contactTable.displayName,
	firstName: contactTable.firstName,
	lastName: contactTable.lastName,
	nickname: contactTable.nickname,
	formerName: contactTable.formerName,
	withoutLastNameAt: contactTable.withoutLastNameAt,
	jobTitle: contactTable.jobTitle,
	company: contactTable.company,
	isDeceased: contactTable.isDeceased,
	deathDate: contactTable.deathDate,
	archivedAt: contactTable.archivedAt,
	birthDate: contactTable.birthDate,
	birthDatePrecision: contactTable.birthDatePrecision,
	birthYearEstimate: contactTable.birthYearEstimate,
	birthdayMuted: contactTable.birthdayMuted,
	updatedAt: contactTable.updatedAt
};

/** A person's own columns as they stood, for taking a change set back (docs/dev/02 §2.28.5). */
export function createDrizzlePersonValueStore(
	db: BunSQLiteDatabase<typeof schema>
): PersonValueStore {
	const seenAs = (viewer: Viewer, id: string) =>
		and(eq(contactTable.id, id), contactVisibleTo(viewer));
	return {
		async valuesOf(viewer, contactId) {
			const row = db.select(personValues).from(contactTable).where(seenAs(viewer, contactId)).get();
			return row
				? { ...row, isDeceased: row.isDeceased === 1, birthdayMuted: row.birthdayMuted === 1 }
				: null;
		},
		async putBack(viewer, contactId, { isDeceased, birthdayMuted, ...values }, audit) {
			db.transaction((tx) => {
				const written = tx
					.update(contactTable)
					.set({
						...values,
						...(isDeceased !== undefined && { isDeceased: isDeceased ? 1 : 0 }),
						...(birthdayMuted !== undefined && { birthdayMuted: birthdayMuted ? 1 : 0 })
					})
					.where(seenAs(viewer, contactId))
					.returning({ id: contactTable.id })
					.all();
				if (audit && written.length > 0) {
					tx.insert(activityLog).values(activityEntry(audit)).run();
				}
			});
		}
	};
}
