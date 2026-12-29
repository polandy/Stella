import {
	and,
	count,
	eq,
	getTableName,
	isNotNull,
	isNull,
	ne,
	not,
	or,
	sql,
	type AnyColumn,
	type SQL
} from 'drizzle-orm';
import { alias, QueryBuilder } from 'drizzle-orm/sqlite-core';
import { activityLog, circle, contact, gift, journalEntry, user } from '../db/schema';
import type { Remover, Viewer } from './visibility';

// The SQL of the pure rules in `visibility.ts` (docs/dev/03 §3.7), so lists filter in the database; `visibility-parity.test.ts` holds the two equal.

/** The contact columns an access decision depends on, on the base table or an alias. */
export interface ContactColumns {
	householdId: AnyColumn;
	visibility: AnyColumn;
	createdBy: AnyColumn;
}

/** Same household and shared or owned by the viewer; takes columns so it works on `contact` and its aliases (e.g. relationship endpoints). */
export function contactColumnsVisibleTo(viewer: Viewer, columns: ContactColumns): SQL {
	return and(
		eq(columns.householdId, viewer.householdId),
		or(eq(columns.visibility, 'shared'), eq(columns.createdBy, viewer.id))
	)!;
}

export function contactVisibleTo(viewer: Viewer): SQL {
	return contactColumnsVisibleTo(viewer, contact);
}

/** Visible and not archived (docs/dev/04 §4.9): for what lists people to choose or be reminded of; the graph and inferred relatives keep `contactVisibleTo`. */
export function contactBrowsableBy(viewer: Viewer): SQL {
	return and(contactVisibleTo(viewer), isNull(contact.archivedAt))!;
}

/** The SQL of `canDeleteContact`: an admin, and a contact they see. */
export function contactDeletableBy(remover: Remover): SQL {
	if (!remover.isAdmin) return sql`0`;
	return contactVisibleTo(remover);
}

/** Who may take an added person back by undo, admin or not: whoever added them and still sees them. */
export function contactTakeBackBy(viewer: Viewer): SQL {
	return and(eq(contact.createdBy, viewer.id), contactVisibleTo(viewer))!;
}

/** The SQL of `canMergeContacts`, row by row: both rows of the pair must match. */
export function contactMergeableBy(remover: Remover): SQL {
	return contactDeletableBy(remover);
}

/** A person the linked book may hold (docs/dev/02 §2.16.3): browsable and shared; a private person never reaches the book, not even through its maker. */
export function contactInBookFor(viewer: Viewer): SQL {
	return and(contactBrowsableBy(viewer), eq(contact.visibility, 'shared'))!;
}

/** Its parent contact visible (the query must join `contact`), and a private child only to its author. */
export function childRecordVisibleTo(
	viewer: Viewer,
	record: { visibility: AnyColumn; createdBy: AnyColumn }
): SQL {
	return and(
		contactVisibleTo(viewer),
		or(eq(record.visibility, 'shared'), eq(record.createdBy, viewer.id))
	)!;
}

/** As `childRecordVisibleTo` with its person not archived, so a record cannot bring them back into view (docs/dev/04 §4.9); the query must join `contact`. */
export function childRecordBrowsableBy(
	viewer: Viewer,
	record: { visibility: AnyColumn; createdBy: AnyColumn }
): SQL {
	return and(childRecordVisibleTo(viewer, record), isNull(contact.archivedAt))!;
}

/** An outing idea's linked moment (docs/dev/02 §2.27.8) as a column, or null when the viewer may not see that entry (`canViewChildRecord`). */
export function linkedMomentVisibleTo(viewer: Viewer, momentId: AnyColumn): SQL<string | null> {
	const name = 'moment_person';
	const person = alias(contact, name);
	return sql<
		string | null
	>`(SELECT ${journalEntry.id} FROM ${journalEntry} INNER JOIN ${contact} ${sql.identifier(name)} ON ${person.id} = ${journalEntry.contactId} WHERE ${journalEntry.id} = ${momentId} AND ${contactColumnsVisibleTo(viewer, person)} AND (${journalEntry.visibility} = 'shared' OR ${journalEntry.createdBy} = ${viewer.id}))`;
}

/** The giver's name where the viewer sees them (docs/dev/03 §3.7); null for none and for a hidden one, so the gift names nobody. */
export function giverNameVisibleTo(viewer: Viewer, giverId: AnyColumn): SQL<string | null> {
	const name = 'gift_giver';
	const person = alias(contact, name);
	return sql<
		string | null
	>`(SELECT ${person.displayName} FROM ${contact} ${sql.identifier(name)} WHERE ${person.id} = ${giverId} AND ${contactColumnsVisibleTo(viewer, person)})`;
}

export interface SurpriseColumns {
	visibility: AnyColumn;
	createdBy: AnyColumn;
	contactId: AnyColumn;
	hiddenFromPerson: AnyColumn;
}

/** The SQL of `canViewSurprise`: a visible child record not hidden from the viewer as its person; the query must join `contact`. */
export function surpriseVisibleTo(viewer: Viewer, record: SurpriseColumns): SQL {
	return and(
		childRecordVisibleTo(viewer, record),
		or(
			eq(record.hiddenFromPerson, 0),
			eq(record.createdBy, viewer.id),
			sql`NOT EXISTS (SELECT 1 FROM ${user} WHERE ${user.id} = ${viewer.id} AND ${user.selfContactId} = ${record.contactId})`
		)
	)!;
}

/** Visible, and its person not archived. */
export function surpriseBrowsableBy(viewer: Viewer, record: SurpriseColumns): SQL {
	return and(surpriseVisibleTo(viewer, record), isNull(contact.archivedAt))!;
}

export interface GiftColumns {
	visibility: AnyColumn;
	createdBy: AnyColumn;
	contactId: AnyColumn;
	hiddenFromRecipient: AnyColumn;
	groupId: AnyColumn;
}

/** The SQL of `canViewGift`: a surprise, kept from every member whose own person its group is for. */
export function giftVisibleTo(viewer: Viewer, record: GiftColumns): SQL {
	const sibling = alias(gift, 'gift_sibling');
	return and(
		surpriseVisibleTo(viewer, { ...record, hiddenFromPerson: record.hiddenFromRecipient }),
		or(
			eq(record.hiddenFromRecipient, 0),
			eq(record.createdBy, viewer.id),
			sql`NOT EXISTS (SELECT 1 FROM ${gift} ${sql.identifier('gift_sibling')} INNER JOIN ${user} ON ${user.selfContactId} = ${sibling.contactId} WHERE ${sibling.groupId} = ${record.groupId} AND ${user.id} = ${viewer.id})`
		)
	)!;
}

/** The columns a stock item's access depends on (docs/dev/02 §2.25.17). */
export interface StockItemColumns {
	id: AnyColumn;
	householdId: AnyColumn;
	visibility: AnyColumn;
	createdBy: AnyColumn;
	count: AnyColumn;
}

/** A column named with its table, as Drizzle leaves it bare in a query of one table and a subquery would read it as its own. */
export const qualified = (column: AnyColumn): SQL =>
	sql`${sql.identifier(getTableName(column.table))}.${sql.identifier(column.name)}`;

/** How many gifts taken from the item pass `which`; built with a join so Drizzle names every column with its table inside the subquery. */
const stockPiece = alias(gift, 'stock_piece');

function stockPiecesWhere(
	stockItemId: AnyColumn,
	which: (piece: typeof stockPiece) => SQL
): SQL<number> {
	const piece = stockPiece;
	const pieces = new QueryBuilder()
		.select({ n: count() })
		.from(piece)
		.innerJoin(contact, eq(contact.id, piece.contactId))
		.where(and(eq(piece.stockItemId, qualified(stockItemId)), which(piece)));
	return sql<number>`(${pieces})`.mapWith(Number);
}

/** The SQL of `hiddenStockPieces`: how many gifts taken from the item the viewer may not see. */
export function hiddenStockPiecesFor(viewer: Viewer, stockItemId: AnyColumn): SQL<number> {
	return stockPiecesWhere(stockItemId, (piece) => not(giftVisibleTo(viewer, piece)));
}

/** How many gifts taken from the item the viewer may see; only the given ones with `givenOnly`. */
export function seenStockPiecesFor(
	viewer: Viewer,
	stockItemId: AnyColumn,
	givenOnly = false
): SQL<number> {
	return stockPiecesWhere(stockItemId, (piece) =>
		and(giftVisibleTo(viewer, piece), givenOnly ? eq(piece.state, 'given') : undefined)!
	);
}

/** The SQL of `canViewStockItem`: the household's, shared or the viewer's own, with a piece left once those hidden from them are not counted. */
export function stockItemVisibleTo(viewer: Viewer, item: StockItemColumns): SQL {
	return and(
		eq(item.householdId, viewer.householdId),
		or(eq(item.visibility, 'shared'), eq(item.createdBy, viewer.id)),
		sql`${item.count} - ${hiddenStockPiecesFor(viewer, item.id)} > 0`
	)!;
}

/** Visible, and its person not archived. */
export function giftBrowsableBy(viewer: Viewer, record: GiftColumns): SQL {
	return and(giftVisibleTo(viewer, record), isNull(contact.archivedAt))!;
}

/** The SQL of `canRemoveAuthored`: visible, and the remover's own or, for an admin, shared; the query must join `contact`. */
export function authoredRemovableBy(
	remover: Remover,
	record: { visibility: AnyColumn; createdBy: AnyColumn }
): SQL {
	const own = eq(record.createdBy, remover.id);
	return and(
		childRecordVisibleTo(remover, record),
		remover.isAdmin ? or(own, eq(record.visibility, 'shared')) : own
	)!;
}

/** The SQL of `canEditAuthored`: visible, and the viewer's own; the query must join `contact`. */
export function authoredEditableBy(
	viewer: Viewer,
	record: { visibility: AnyColumn; createdBy: AnyColumn }
): SQL {
	return and(childRecordVisibleTo(viewer, record), eq(record.createdBy, viewer.id))!;
}

/** Both endpoints visible; pass the two aliased contact tables the query joins. */
export function relationshipVisibleTo(
	viewer: Viewer,
	fromContact: ContactColumns,
	toContact: ContactColumns
): SQL {
	return and(
		contactColumnsVisibleTo(viewer, fromContact),
		contactColumnsVisibleTo(viewer, toContact)
	)!;
}

/** A contact's rule (household, shared or owned) over a circle's columns, base table or alias. */
export function circleColumnsVisibleTo(viewer: Viewer, columns: ContactColumns): SQL {
	return contactColumnsVisibleTo(viewer, columns);
}

/** Its circle and its contact both visible. */
export function membershipVisibleTo(
	viewer: Viewer,
	circle: ContactColumns,
	contact: ContactColumns
): SQL {
	return and(circleColumnsVisibleTo(viewer, circle), contactColumnsVisibleTo(viewer, contact))!;
}

/** Its circle visible (the query must join `circle`), and a private photo only to whoever added it. */
export function circlePhotoVisibleTo(
	viewer: Viewer,
	record: { visibility: AnyColumn; createdBy: AnyColumn }
): SQL {
	return circlePhotoColumnsVisibleTo(viewer, circle, record);
}

/** Over an aliased circle, for a query that joins `circle` otherwise. */
export function circlePhotoColumnsVisibleTo(
	viewer: Viewer,
	circleColumns: ContactColumns,
	record: { visibility: AnyColumn; createdBy: AnyColumn }
): SQL {
	return and(
		circleColumnsVisibleTo(viewer, circleColumns),
		or(eq(record.visibility, 'shared'), eq(record.createdBy, viewer.id))
	)!;
}

/** The SQL of `canRemoveCirclePhoto`: visible, and the remover's own or, for an admin, shared; the query must join `circle`. */
export function circlePhotoRemovableBy(
	remover: Remover,
	record: { visibility: AnyColumn; createdBy: AnyColumn }
): SQL {
	const own = eq(record.createdBy, remover.id);
	return and(
		circlePhotoVisibleTo(remover, record),
		remover.isAdmin ? or(own, eq(record.visibility, 'shared')) : own
	)!;
}

/** The SQL of `canDeleteCircle`: visible, and the remover's own or, for an admin, shared. */
export function circleDeletableBy(remover: Remover): SQL {
	const own = eq(circle.createdBy, remover.id);
	return and(
		circleColumnsVisibleTo(remover, circle),
		remover.isAdmin ? or(own, eq(circle.visibility, 'shared')) : own
	)!;
}

/** Same household, shared or the viewer's own action; scoped by the entry itself, since what it describes may be gone. */
export function activityVisibleTo(viewer: Viewer): SQL {
	return and(
		eq(activityLog.householdId, viewer.householdId),
		or(eq(activityLog.visibility, 'shared'), eq(activityLog.actorId, viewer.id))
	)!;
}

/** A member who signs in, not the system actor named for the linked book (docs/dev/02 §2.16.3). */
export function isMemberAccount(): SQL {
	return eq(user.kind, 'member');
}

/** A current member who says which person they are: whom a surprise is kept from (docs/dev/02 §2.25.11). */
export function isCurrentMemberWithOwnPerson(): SQL {
	return and(isNotNull(user.selfContactId), isNull(user.removedAt), isMemberAccount())!;
}

/** The SQL of `canRemoveMember`: an admin, another current member of the same household. */
export function memberRemovableBy(remover: Remover): SQL {
	if (!remover.isAdmin) return sql`0`;
	return and(
		eq(user.householdId, remover.householdId),
		ne(user.id, remover.id),
		isNull(user.removedAt),
		isMemberAccount()
	)!;
}

/** The SQL of `canRestoreMember`: an admin, a former member of the same household. */
export function memberRestorableBy(remover: Remover): SQL {
	if (!remover.isAdmin) return sql`0`;
	return and(
		eq(user.householdId, remover.householdId),
		ne(user.id, remover.id),
		isNotNull(user.removedAt),
		isMemberAccount()
	)!;
}
