import { and, asc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import {
	childRecordBrowsableBy,
	contactBrowsableBy,
	giftBrowsableBy,
	hiddenStockPiecesFor,
	seenStockPiecesFor,
	stockItemVisibleTo,
	surpriseBrowsableBy
} from '../access/query-scoping';
import type { Viewer } from '../access/visibility';
import type { SearchRepository } from '../domain/search/search';
import {
	activityIdea,
	contact,
	entryTag,
	gift,
	giftStockItem,
	journalEntry,
	journalEntryTag,
	journalSubject,
	note,
	todo
} from './schema';
import type * as schema from './schema';
import {
	contactFts,
	giftFts,
	giftStockFts,
	journalFts,
	noteFts,
	planFts,
	todoFts
} from './search-schema';

// Drizzle adapter for the SearchRepository port: FTS5 matches joined to their rows, scoped so private records never reach another member and an archived person's records are left out (`childRecordBrowsableBy`); bm25, best first.

export function createDrizzleSearchRepository(
	db: BunSQLiteDatabase<typeof schema>
): SearchRepository {
	/** The further people each moment is about that the viewer sees, in order. */
	const othersOf = (viewer: Viewer, entryIds: string[]) => {
		const rows = db
			.select({ entryId: journalSubject.journalEntryId, name: contact.displayName })
			.from(journalSubject)
			.innerJoin(contact, eq(journalSubject.contactId, contact.id))
			.where(and(inArray(journalSubject.journalEntryId, entryIds), contactBrowsableBy(viewer)))
			.orderBy(asc(sql`${journalSubject}.rowid`))
			.all();
		const byEntry = new Map<string, string[]>();
		for (const row of rows)
			byEntry.set(row.entryId, [...(byEntry.get(row.entryId) ?? []), row.name]);
		return byEntry;
	};

	/** Best first, with all their people. */
	const moments = (viewer: Viewer, ftsQuery: string, where: SQL | undefined, limit: number) => {
		const hits = momentHits(viewer, ftsQuery, where, limit);
		const others = othersOf(
			viewer,
			hits.map((h) => h.entryId)
		);
		return hits.map((h) => ({ ...h, otherNames: others.get(h.entryId) ?? [] }));
	};

	const momentHits = (viewer: Viewer, ftsQuery: string, where: SQL | undefined, limit: number) =>
		db
			.select({
				entryId: journalEntry.id,
				title: journalEntry.title,
				body: journalEntry.body,
				visibility: journalEntry.visibility,
				entryDate: journalEntry.entryDate,
				contactId: contact.id,
				contactName: contact.displayName
			})
			.from(journalFts)
			.innerJoin(journalEntry, eq(journalFts.entryId, journalEntry.id))
			.innerJoin(contact, eq(journalEntry.contactId, contact.id))
			.where(
				and(
					sql`journal_fts MATCH ${ftsQuery}`,
					where,
					childRecordBrowsableBy(viewer, {
						visibility: journalEntry.visibility,
						createdBy: journalEntry.createdBy
					})
				)
			)
			.orderBy(sql`bm25(journal_fts)`)
			.limit(limit)
			.all();

	return {
		async searchContacts(viewer: Viewer, ftsQuery: string) {
			return db
				.select({
					id: contact.id,
					displayName: contact.displayName,
					description: contact.description,
					avatarPhotoId: contact.avatarPhotoId,
					formerName: contact.formerName,
					jobTitle: contact.jobTitle,
					company: contact.company,
					firstName: contact.firstName,
					lastName: contact.lastName,
					nickname: contact.nickname,
					howWeMet: contact.howWeMet,
					metPlace: contact.metPlace
				})
				.from(contactFts)
				.innerJoin(contact, eq(contactFts.contactId, contact.id))
				.where(and(sql`contact_fts MATCH ${ftsQuery}`, contactBrowsableBy(viewer)))
				.orderBy(asc(contact.displayName), asc(contact.id))
				.all();
		},

		async searchNotes(viewer: Viewer, ftsQuery: string, limit: number) {
			return db
				.select({
					noteId: note.id,
					title: note.title,
					body: note.body,
					visibility: note.visibility,
					contactId: contact.id,
					contactName: contact.displayName
				})
				.from(noteFts)
				.innerJoin(note, eq(noteFts.noteId, note.id))
				.innerJoin(contact, eq(note.contactId, contact.id))
				.where(
					and(
						sql`note_fts MATCH ${ftsQuery}`,
						childRecordBrowsableBy(viewer, {
							visibility: note.visibility,
							createdBy: note.createdBy
						})
					)
				)
				.orderBy(sql`bm25(note_fts)`)
				.limit(limit)
				.all();
		},

		async searchGifts(viewer: Viewer, ftsQuery: string, limit: number) {
			return db
				.select({
					giftId: gift.id,
					title: gift.title,
					state: gift.state,
					givenOn: gift.givenOn,
					visibility: gift.visibility,
					hiddenFromRecipient: gift.hiddenFromRecipient,
					contactId: contact.id,
					contactName: contact.displayName
				})
				.from(giftFts)
				.innerJoin(gift, eq(giftFts.giftId, gift.id))
				.innerJoin(contact, eq(gift.contactId, contact.id))
				.where(and(sql`gift_fts MATCH ${ftsQuery}`, giftBrowsableBy(viewer, gift)))
				.orderBy(sql`bm25(gift_fts)`)
				.limit(limit)
				.all()
				.map(({ hiddenFromRecipient, ...hit }) => ({
					...hit,
					hiddenFromPerson: hiddenFromRecipient !== 0
				}));
		},

		async searchTodos(viewer: Viewer, ftsQuery: string, limit: number) {
			return db
				.select({
					todoId: todo.id,
					title: todo.title,
					doneAt: todo.doneAt,
					doneOn: todo.doneOn,
					visibility: todo.visibility,
					contactId: contact.id,
					contactName: contact.displayName
				})
				.from(todoFts)
				.innerJoin(todo, eq(todoFts.todoId, todo.id))
				.innerJoin(contact, eq(todo.contactId, contact.id))
				.where(
					and(
						sql`todo_fts MATCH ${ftsQuery}`,
						childRecordBrowsableBy(viewer, {
							visibility: todo.visibility,
							createdBy: todo.createdBy
						})
					)
				)
				.orderBy(sql`${todo.doneAt} IS NOT NULL`, sql`bm25(todo_fts)`)
				.limit(limit)
				.all()
				.map(({ doneAt, ...hit }) => ({ ...hit, done: doneAt !== null }));
		},

		async searchPlans(viewer: Viewer, ftsQuery: string, limit: number) {
			return db
				.select({
					planId: activityIdea.id,
					title: activityIdea.title,
					doneAt: activityIdea.doneAt,
					doneOn: activityIdea.doneOn,
					visibility: activityIdea.visibility,
					hiddenFromPerson: activityIdea.hiddenFromPerson,
					contactId: contact.id,
					contactName: contact.displayName
				})
				.from(planFts)
				.innerJoin(activityIdea, eq(planFts.planId, activityIdea.id))
				.innerJoin(contact, eq(activityIdea.contactId, contact.id))
				.where(and(sql`plan_fts MATCH ${ftsQuery}`, surpriseBrowsableBy(viewer, activityIdea)))
				.orderBy(sql`${activityIdea.doneAt} IS NOT NULL`, sql`bm25(plan_fts)`)
				.limit(limit)
				.all()
				.map(({ doneAt, hiddenFromPerson, ...hit }) => ({
					...hit,
					done: doneAt !== null,
					hiddenFromPerson: hiddenFromPerson !== 0
				}));
		},

		async searchStock(viewer: Viewer, ftsQuery: string, limit: number) {
			const free =
				sql<number>`max(0, ${giftStockItem.count} - ${hiddenStockPiecesFor(viewer, giftStockItem.id)} - ${seenStockPiecesFor(viewer, giftStockItem.id)})`.mapWith(
					Number
				);
			return db
				.select({
					stockItemId: giftStockItem.id,
					title: giftStockItem.title,
					free,
					storedAt: giftStockItem.storedAt,
					description: giftStockItem.description,
					ageFrom: giftStockItem.ageFrom,
					ageTo: giftStockItem.ageTo,
					visibility: giftStockItem.visibility
				})
				.from(giftStockFts)
				.innerJoin(giftStockItem, eq(giftStockFts.stockItemId, giftStockItem.id))
				.where(
					and(sql`gift_stock_fts MATCH ${ftsQuery}`, stockItemVisibleTo(viewer, giftStockItem))
				)
				.orderBy(sql`${free} = 0`, sql`bm25(gift_stock_fts)`)
				.limit(limit)
				.all();
		},

		async searchMoments(viewer: Viewer, ftsQuery: string, limit: number) {
			return moments(viewer, ftsQuery, undefined, limit);
		},

		// The tag's word is matched as a phrase only so the snippet is cut around it; every entry with the tag has it in its body.
		async searchMomentsByTag(viewer: Viewer, tagKey: string, limit: number) {
			const carriesTag = inArray(
				journalEntry.id,
				db
					.select({ id: journalEntryTag.journalEntryId })
					.from(journalEntryTag)
					.innerJoin(entryTag, eq(entryTag.id, journalEntryTag.entryTagId))
					.where(and(eq(entryTag.householdId, viewer.householdId), eq(entryTag.key, tagKey)))
			);
			return moments(viewer, `"${tagKey.replaceAll('"', '')}"`, carriesTag, limit);
		}
	};
}
