import { and, count, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { alias, type AnySQLiteColumn, type SQLiteTable } from 'drizzle-orm/sqlite-core';
import {
	NO_RECORDS,
	type PersonStanding,
	type RecordCountKind
} from '../../commands/record-counts';
import {
	childRecordVisibleTo,
	contactVisibleTo,
	giftVisibleTo,
	membershipVisibleTo,
	relationshipVisibleTo,
	surpriseVisibleTo
} from '../access/query-scoping';
import type { Viewer } from '../access/visibility';
import type { PersonStandingReads } from '../domain/contacts/remove-contact';
import type * as schema from './schema';
import {
	activityIdea,
	circle,
	circleMembership,
	contact,
	contactField,
	contactTag,
	gift,
	homeMember,
	importantDate,
	interaction,
	journalEntry,
	journalSubject,
	note,
	photo,
	relationship,
	todo
} from './schema';

// What stands on each person, counted under the same rules their page lists it by (docs/dev/02 §2.28.15).

/** An entry with further subjects outlives its anchor. */
const isAboutOthersToo = sql<boolean>`exists (select 1 from ${journalSubject} where ${journalSubject.journalEntryId} = ${journalEntry.id})`;
/** Such an entry's photos stay with it. */
const isOfSuchAnEntry = sql<boolean>`exists (select 1 from ${journalSubject} where ${journalSubject.journalEntryId} = ${photo.journalEntryId})`;

export function createDrizzlePersonStandingReads(
	db: BunSQLiteDatabase<typeof schema>
): PersonStandingReads {
	return {
		async standingsOf(viewer: Viewer, ids: readonly string[]) {
			const people = db
				.select({
					id: contact.id,
					visibility: contact.visibility,
					createdAt: contact.createdAt
				})
				.from(contact)
				.where(and(inArray(contact.id, [...ids]), contactVisibleTo(viewer)))
				.all();
			const standings = new Map<string, PersonStanding>(
				people.map(({ id, visibility, createdAt }) => [
					id,
					{ visibility, createdAt, counts: { ...NO_RECORDS } }
				])
			);
			const add = (kind: RecordCountKind, rows: readonly { id: string | null; n: number }[]) => {
				for (const { id, n } of rows) {
					const standing = id === null ? undefined : standings.get(id);
					if (standing) standing.counts[kind] += n;
				}
			};
			/** The rows of `table` hanging on each person that pass `where`. */
			const hanging = (
				table: SQLiteTable,
				contactId: AnySQLiteColumn,
				where: SQL = contactVisibleTo(viewer)
			) =>
				db
					.select({ id: contact.id, n: count() })
					.from(table)
					.innerJoin(contact, eq(contact.id, contactId))
					.where(and(inArray(contact.id, [...ids]), where))
					.groupBy(contact.id)
					.all();

			const entry = childRecordVisibleTo(viewer, journalEntry);
			add(
				'moment',
				hanging(journalEntry, journalEntry.contactId, and(entry, sql`not ${isAboutOthersToo}`))
			);
			add(
				'sharedMoment',
				hanging(journalEntry, journalEntry.contactId, and(entry, isAboutOthersToo))
			);
			add(
				'sharedMoment',
				db
					.select({ id: journalSubject.contactId, n: count() })
					.from(journalSubject)
					.innerJoin(journalEntry, eq(journalEntry.id, journalSubject.journalEntryId))
					.innerJoin(contact, eq(contact.id, journalEntry.contactId))
					.where(and(inArray(journalSubject.contactId, [...ids]), entry))
					.groupBy(journalSubject.contactId)
					.all()
			);
			add('note', hanging(note, note.contactId, childRecordVisibleTo(viewer, note)));
			add(
				'interaction',
				hanging(interaction, interaction.contactId, childRecordVisibleTo(viewer, interaction))
			);
			// A cut is the framing of a photo counted already.
			const picture = and(childRecordVisibleTo(viewer, photo), isNull(photo.framingOf));
			add('photo', hanging(photo, photo.contactId, and(picture, sql`not ${isOfSuchAnEntry}`)));
			add('sharedPhoto', hanging(photo, photo.contactId, and(picture, isOfSuchAnEntry)));
			add('date', hanging(importantDate, importantDate.contactId));
			add('field', hanging(contactField, contactField.contactId));
			add('field', hanging(homeMember, homeMember.contactId));
			add('tag', hanging(contactTag, contactTag.contactId));
			const seenGift = giftVisibleTo(viewer, gift);
			add('giftIdea', hanging(gift, gift.contactId, and(seenGift, eq(gift.state, 'idea'))));
			add('gift', hanging(gift, gift.contactId, and(seenGift, sql`${gift.state} <> 'idea'`)));
			add('todo', hanging(todo, todo.contactId, childRecordVisibleTo(viewer, todo)));
			add(
				'plan',
				hanging(activityIdea, activityIdea.contactId, surpriseVisibleTo(viewer, activityIdea))
			);
			add(
				'circle',
				db
					.select({ id: circleMembership.contactId, n: count() })
					.from(circleMembership)
					.innerJoin(circle, eq(circle.id, circleMembership.circleId))
					.innerJoin(contact, eq(contact.id, circleMembership.contactId))
					.where(and(inArray(contact.id, [...ids]), membershipVisibleTo(viewer, circle, contact)))
					.groupBy(circleMembership.contactId)
					.all()
			);
			const from = alias(contact, 'from_c');
			const to = alias(contact, 'to_c');
			for (const end of [relationship.fromContactId, relationship.toContactId])
				add(
					'relationship',
					db
						.select({ id: end, n: count() })
						.from(relationship)
						.innerJoin(from, eq(from.id, relationship.fromContactId))
						.innerJoin(to, eq(to.id, relationship.toContactId))
						.where(and(inArray(end, [...ids]), relationshipVisibleTo(viewer, from, to)))
						.groupBy(end)
						.all()
				);
			return Object.fromEntries(standings);
		}
	};
}
