import { and, desc, eq, inArray, lt, or, sql } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { authoredRemovableBy, childRecordVisibleTo } from '../access/query-scoping';
import type { DeletedPhotoFiles } from '../domain/media/avatars';
import type { Remover, Visibility, Viewer } from '../access/visibility';
import { activityEntry, type ActivityOf } from '../domain/activity/activity';
import type { HeldEntry } from '../domain/journal/written';
import type {
	JournalCursor,
	JournalEntry,
	JournalRepository,
	NewJournalEntry
} from '../domain/journal/journal';
import type { IdGenerator } from '../id';
import { sweepEntryTags, writeEntryTags } from './entry-tags';
import { insertFurtherSubjects, journalAbout, setEntrySubjects } from './journal-subjects';
import { subjectKeyOf } from '../domain/journal/subjects';
import type * as schema from './schema';
import {
	activityLog,
	contact,
	journalEntry,
	journalImmichPhoto,
	journalMention,
	journalSubject,
	photo,
	user
} from './schema';

// Drizzle adapter for the JournalRepository port, scoped by `childRecordVisibleTo` (a private entry or one on a private contact reaches only those allowed); `journal_day_slot` backs the domain's per-day upsert; an entry reads in each subject's journal, with its anchor's visibility (docs/dev/02 §2.20.3).

const columns = {
	id: journalEntry.id,
	contactId: journalEntry.contactId,
	createdBy: journalEntry.createdBy,
	visibility: journalEntry.visibility,
	entryDate: journalEntry.entryDate,
	title: journalEntry.title,
	body: journalEntry.body,
	createdAt: journalEntry.createdAt,
	updatedAt: journalEntry.updatedAt
};

export function createDrizzleJournalRepository(
	db: BunSQLiteDatabase<typeof schema>,
	ids: IdGenerator
): JournalRepository {
	const removableBy = (remover: Remover) =>
		authoredRemovableBy(remover, {
			visibility: journalEntry.visibility,
			createdBy: journalEntry.createdBy
		});

	/** Each entry with its subjects, the anchor first. */
	const withSubjects = (rows: Omit<JournalEntry, 'subjectIds'>[]): JournalEntry[] => {
		if (rows.length === 0) return [];
		const further = new Map<string, string[]>();
		for (const row of db
			.select({ entryId: journalSubject.journalEntryId, contactId: journalSubject.contactId })
			.from(journalSubject)
			.where(
				inArray(
					journalSubject.journalEntryId,
					rows.map((r) => r.id)
				)
			)
			.orderBy(sql`rowid`)
			.all()) {
			further.set(row.entryId, [...(further.get(row.entryId) ?? []), row.contactId]);
		}
		return rows.map((r) => ({ ...r, subjectIds: [r.contactId, ...(further.get(r.id) ?? [])] }));
	};

	return {
		async findDay(p: {
			authorId: string;
			subjectIds: readonly string[];
			entryDate: string;
			visibility: Visibility;
		}): Promise<JournalEntry | null> {
			const row = db
				.select(columns)
				.from(journalEntry)
				.where(
					and(
						eq(journalEntry.subjectKey, subjectKeyOf(p.subjectIds)),
						eq(journalEntry.createdBy, p.authorId),
						eq(journalEntry.entryDate, p.entryDate),
						eq(journalEntry.visibility, p.visibility)
					)
				)
				.get();
			return row ? withSubjects([row])[0] : null;
		},

		async insert(e: NewJournalEntry) {
			db.transaction((tx) => {
				tx.insert(journalEntry)
					.values({
						id: e.id,
						contactId: e.subjectIds[0],
						subjectKey: subjectKeyOf(e.subjectIds),
						createdBy: e.createdBy,
						visibility: e.visibility,
						entryDate: e.entryDate,
						title: e.title,
						body: e.body,
						createdAt: e.createdAt,
						updatedAt: e.updatedAt
					})
					.run();
				insertFurtherSubjects(tx, e.id, e.subjectIds);
			});
		},

		async updateBody(p: {
			householdId: string;
			id: string;
			title: string | null;
			body: string;
			updatedAt: number;
		}) {
			db.update(journalEntry)
				.set({ title: p.title, body: p.body, updatedAt: p.updatedAt })
				.where(
					and(eq(journalEntry.id, p.id), inArray(journalEntry.id, inHousehold(db, p.householdId)))
				)
				.run();
		},

		async updateOwn(p: {
			householdId: string;
			authorId: string;
			id: string;
			title: string | null;
			body: string;
			updatedAt: number;
		}): Promise<boolean> {
			return (
				db
					.update(journalEntry)
					.set({ title: p.title, body: p.body, updatedAt: p.updatedAt })
					.where(
						and(
							eq(journalEntry.id, p.id),
							eq(journalEntry.createdBy, p.authorId),
							inArray(journalEntry.id, inHousehold(db, p.householdId))
						)
					)
					.returning({ id: journalEntry.id })
					.all().length > 0
			);
		},

		async setSubjectsOwn(p: {
			householdId: string;
			authorId: string;
			id: string;
			subjectIds: readonly string[];
			updatedAt: number;
		}): Promise<string | null> {
			return db.transaction((tx) => {
				const own = tx
					.select({ id: journalEntry.id })
					.from(journalEntry)
					.where(
						and(
							eq(journalEntry.id, p.id),
							eq(journalEntry.createdBy, p.authorId),
							inArray(journalEntry.id, inHousehold(tx, p.householdId))
						)
					)
					.get();
				return own ? setEntrySubjects(tx, p.id, p.subjectIds, p.updatedAt) : null;
			});
		},

		async listForContactVisibleTo(viewer: Viewer, contactId: string): Promise<JournalEntry[]> {
			return withSubjects(
				db
					.select(columns)
					.from(journalEntry)
					.innerJoin(contact, eq(journalEntry.contactId, contact.id))
					.where(
						and(
							journalAbout(contactId),
							childRecordVisibleTo(viewer, {
								visibility: journalEntry.visibility,
								createdBy: journalEntry.createdBy
							})
						)
					)
					.orderBy(desc(journalEntry.entryDate), desc(journalEntry.createdAt))
					.all()
			);
		},

		async listPageForContactVisibleTo(
			viewer: Viewer,
			contactId: string,
			opts: { limit: number; before?: JournalCursor }
		): Promise<JournalEntry[]> {
			const conditions = [
				journalAbout(contactId),
				childRecordVisibleTo(viewer, {
					visibility: journalEntry.visibility,
					createdBy: journalEntry.createdBy
				})
			];
			if (opts.before) {
				const { entryDate, createdAt } = opts.before;
				// Keyset: strictly older than the cursor in (entryDate, createdAt) order.
				conditions.push(
					or(
						lt(journalEntry.entryDate, entryDate),
						and(eq(journalEntry.entryDate, entryDate), lt(journalEntry.createdAt, createdAt))
					)!
				);
			}
			return withSubjects(
				db
					.select(columns)
					.from(journalEntry)
					.innerJoin(contact, eq(journalEntry.contactId, contact.id))
					.where(and(...conditions))
					.orderBy(desc(journalEntry.entryDate), desc(journalEntry.createdAt))
					.limit(opts.limit)
					.all()
			);
		},

		async findRemovableBy(remover: Remover, id: string) {
			const row = db
				.select({
					id: journalEntry.id,
					contactId: journalEntry.contactId,
					person: contact.displayName,
					personVisibility: contact.visibility,
					authorId: journalEntry.createdBy,
					authorName: user.name
				})
				.from(journalEntry)
				.innerJoin(contact, eq(journalEntry.contactId, contact.id))
				.innerJoin(user, eq(journalEntry.createdBy, user.id))
				.where(and(eq(journalEntry.id, id), removableBy(remover)))
				.get();
			return row ?? null;
		},

		async deleteRemovableBy(
			remover: Remover,
			id: string,
			audit: ActivityOf<'record.removed'> | null,
			onlyIf?: (held: HeldEntry) => boolean
		): Promise<DeletedPhotoFiles[] | 'changed' | null> {
			return db.transaction((tx) => {
				// SQLite's DELETE takes no join, so the rule — which needs the contact — picks the id.
				const removable = tx
					.select({ id: journalEntry.id, householdId: contact.householdId })
					.from(journalEntry)
					.innerJoin(contact, eq(journalEntry.contactId, contact.id))
					.where(and(eq(journalEntry.id, id), removableBy(remover)))
					.get();
				if (!removable) return null;
				if (onlyIf) {
					const text = tx
						.select({ title: journalEntry.title, body: journalEntry.body })
						.from(journalEntry)
						.where(eq(journalEntry.id, id))
						.get()!;
					const shape = { sizeBytes: photo.sizeBytes, width: photo.width, height: photo.height };
					const photos = tx.select(shape).from(photo).where(eq(photo.journalEntryId, id)).all();
					const linked = tx
						.select({ assetId: journalImmichPhoto.assetId })
						.from(journalImmichPhoto)
						.where(eq(journalImmichPhoto.journalEntryId, id))
						.all();
					const immichAssetIds = linked.map((row) => row.assetId);
					if (!onlyIf({ ...text, photos, immichAssetIds })) return 'changed';
				}

				// The photos go first: `photo.journal_entry_id` has no cascade (docs/dev/03 §photo), so the entry's delete would be refused; their bytes go back to be unlinked.
				const files = tx
					.delete(photo)
					.where(eq(photo.journalEntryId, id))
					.returning({ filePath: photo.filePath, thumbPath: photo.thumbPath })
					.all();
				tx.delete(journalEntry).where(eq(journalEntry.id, id)).run();
				sweepEntryTags(tx, removable.householdId);
				if (audit) tx.insert(activityLog).values(activityEntry(audit)).run();
				return files;
			});
		},

		async replaceMentions(
			householdId: string,
			journalEntryId: string,
			contactIds: string[]
		): Promise<void> {
			db.transaction((tx) => {
				if (!isInHousehold(tx, householdId, journalEntryId)) return;
				tx.delete(journalMention).where(eq(journalMention.journalEntryId, journalEntryId)).run();
				if (contactIds.length > 0) {
					tx.insert(journalMention)
						.values(contactIds.map((contactId) => ({ journalEntryId, contactId })))
						.run();
				}
			});
		},

		async listMentionedContactIds(journalEntryId: string): Promise<string[]> {
			return db
				.select({ contactId: journalMention.contactId })
				.from(journalMention)
				.where(eq(journalMention.journalEntryId, journalEntryId))
				.all()
				.map((r) => r.contactId);
		},

		async replaceTags(householdId: string, journalEntryId: string, names: string[]): Promise<void> {
			db.transaction((tx) => {
				if (isInHousehold(tx, householdId, journalEntryId)) {
					writeEntryTags(tx, ids, journalEntryId, names);
				}
			});
		}
	};
}

type Db = BunSQLiteDatabase<typeof schema>;

// SQLite's UPDATE takes no join, so a write reaches its household through the entry ids its people belong to.
function inHousehold(db: Db, householdId: string) {
	return db
		.select({ id: journalEntry.id })
		.from(journalEntry)
		.innerJoin(contact, eq(journalEntry.contactId, contact.id))
		.where(eq(contact.householdId, householdId));
}

function isInHousehold(db: Db, householdId: string, entryId: string): boolean {
	return (
		db
			.select({ id: journalEntry.id })
			.from(journalEntry)
			.innerJoin(contact, eq(journalEntry.contactId, contact.id))
			.where(and(eq(journalEntry.id, entryId), eq(contact.householdId, householdId)))
			.get() !== undefined
	);
}
