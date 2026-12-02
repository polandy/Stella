import { and, eq, inArray } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { contactVisibleTo } from '../access/query-scoping';
import { canViewContact, type Viewer } from '../access/visibility';
import { activityEntry, type ActivityOf } from '../domain/activity/activity';
import type { ImmichHolder, ImmichLink, ImmichLinkRepository } from '../domain/immich/links';
import type * as schema from './schema';
import { activityLog, contact, immichLink } from './schema';

// Drizzle adapter for the ImmichLinkRepository port, scoped by `contactVisibleTo` (docs/dev/02 §2.24.2), writing the activity-log line in the same transaction; the unique index refuses a second contact as `taken`, never a server error.

function isPersonTaken(error: unknown): boolean {
	return (
		error instanceof Error &&
		'code' in error &&
		error.code === 'SQLITE_CONSTRAINT_UNIQUE' &&
		error.message.includes('immich_link.immich_person_id')
	);
}

export function createDrizzleImmichLinkRepository(
	db: BunSQLiteDatabase<typeof schema>
): ImmichLinkRepository {
	return {
		async findForContactVisibleTo(viewer: Viewer, contactId: string): Promise<ImmichLink | null> {
			const row = db
				.select({
					contactId: immichLink.contactId,
					immichPersonId: immichLink.immichPersonId,
					linkedBy: immichLink.linkedBy,
					linkedAt: immichLink.linkedAt
				})
				.from(immichLink)
				.innerJoin(contact, eq(immichLink.contactId, contact.id))
				.where(and(eq(immichLink.contactId, contactId), contactVisibleTo(viewer)))
				.get();
			return row ?? null;
		},

		async linkedContactIdsVisibleTo(viewer: Viewer): Promise<Set<string>> {
			const rows = db
				.select({ contactId: immichLink.contactId })
				.from(immichLink)
				.innerJoin(contact, eq(immichLink.contactId, contact.id))
				.where(contactVisibleTo(viewer))
				.all();
			return new Set(rows.map((row) => row.contactId));
		},

		async holdersOf(
			viewer: Viewer,
			immichPersonIds: readonly string[]
		): Promise<Map<string, ImmichHolder>> {
			const holders = new Map<string, ImmichHolder>();
			if (immichPersonIds.length === 0) return holders;
			// Unscoped on purpose: a face held by a contact the viewer cannot see is still taken; what they learn about it is decided per row.
			const rows = db
				.select({
					immichPersonId: immichLink.immichPersonId,
					contactId: contact.id,
					displayName: contact.displayName,
					householdId: contact.householdId,
					ownerId: contact.createdBy,
					visibility: contact.visibility
				})
				.from(immichLink)
				.innerJoin(contact, eq(immichLink.contactId, contact.id))
				.where(inArray(immichLink.immichPersonId, [...immichPersonIds]))
				.all();
			for (const row of rows) {
				const visible = canViewContact(viewer, row);
				holders.set(row.immichPersonId, {
					contactId: row.contactId,
					name: visible ? row.displayName : null
				});
			}
			return holders;
		},

		async save(link: ImmichLink, audit: ActivityOf<'immich.linked'>): Promise<'saved' | 'taken'> {
			try {
				db.transaction((tx) => {
					tx.insert(immichLink)
						.values(link)
						.onConflictDoUpdate({
							target: immichLink.contactId,
							set: {
								immichPersonId: link.immichPersonId,
								linkedBy: link.linkedBy,
								linkedAt: link.linkedAt
							}
						})
						.run();
					tx.insert(activityLog).values(activityEntry(audit)).run();
				});
				return 'saved';
			} catch (error) {
				if (isPersonTaken(error)) return 'taken';
				throw error;
			}
		},

		async remove(contactId: string, audit: ActivityOf<'immich.unlinked'>): Promise<boolean> {
			return db.transaction((tx) => {
				const removed = tx
					.delete(immichLink)
					.where(eq(immichLink.contactId, contactId))
					.returning({ contactId: immichLink.contactId })
					.all();
				if (removed.length === 0) return false;
				tx.insert(activityLog).values(activityEntry(audit)).run();
				return true;
			});
		}
	};
}
