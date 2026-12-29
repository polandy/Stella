import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import {
	giftVisibleTo,
	hiddenStockPiecesFor,
	seenStockPiecesFor,
	stockItemVisibleTo
} from '../access/query-scoping';
import type { Viewer } from '../access/visibility';
import type { StockItem, StockRead, StockRepository } from '../domain/gifts/stock';
import { whenOfColumns } from '../../when/when';
import type * as schema from './schema';
import { contact, gift, giftStockItem, photo } from './schema';

// Drizzle adapter for StockRepository (docs/dev/02 §2.25.17): every read through `stockItemVisibleTo`, each piece counted only where the viewer may see its gift.

export function createDrizzleStockRepository(
	db: BunSQLiteDatabase<typeof schema>
): StockRepository {
	function read(viewer: Viewer, id?: string): StockRead[] {
		return db
			.select({
				item: giftStockItem,
				hidden: hiddenStockPiecesFor(viewer, giftStockItem.id),
				assigned: seenStockPiecesFor(viewer, giftStockItem.id),
				given: seenStockPiecesFor(viewer, giftStockItem.id, true),
				photoId: photo.id
			})
			.from(giftStockItem)
			.leftJoin(photo, eq(photo.giftStockItemId, giftStockItem.id))
			.where(
				and(
					stockItemVisibleTo(viewer, giftStockItem),
					id === undefined ? undefined : eq(giftStockItem.id, id)
				)
			)
			.orderBy(desc(giftStockItem.createdAt), desc(giftStockItem.id))
			.all();
	}

	return {
		async insert(item: StockItem) {
			db.insert(giftStockItem).values(item).run();
		},

		async listVisibleTo(viewer) {
			return read(viewer);
		},

		async findVisibleTo(viewer, id) {
			return read(viewer, id)[0] ?? null;
		},

		async update(householdId, item) {
			db.transaction((tx) => {
				tx.update(giftStockItem)
					.set(item)
					.where(and(eq(giftStockItem.id, item.id), eq(giftStockItem.householdId, householdId)))
					.run();
				tx.update(photo)
					.set({ visibility: item.visibility })
					.where(and(eq(photo.giftStockItemId, item.id), eq(photo.householdId, householdId)))
					.run();
			});
		},

		async remove(householdId, id) {
			return db.transaction((tx) => {
				const owned = tx
					.select({ id: giftStockItem.id })
					.from(giftStockItem)
					.where(and(eq(giftStockItem.id, id), eq(giftStockItem.householdId, householdId)))
					.get();
				if (!owned) return null;
				// No ON DELETE on `gift.stock_item_id` (ADR-134's pattern): the gifts let go first.
				tx.update(gift).set({ stockItemId: null }).where(eq(gift.stockItemId, id)).run();
				tx.delete(giftStockItem).where(eq(giftStockItem.id, id)).run();
				const picture = tx
					.delete(photo)
					.where(eq(photo.giftStockItemId, id))
					.returning({ filePath: photo.filePath })
					.get();
				return picture?.filePath ?? null;
			});
		},

		async piecesVisibleTo(viewer, stockItemIds) {
			if (stockItemIds.length === 0) return [];
			return (
				db
					.select({
						stockItemId: gift.stockItemId,
						giftId: gift.id,
						contactId: gift.contactId,
						contactName: contact.displayName,
						avatarPhotoId: contact.avatarPhotoId,
						state: gift.state,
						whenKind: gift.whenKind,
						whenOn: gift.whenOn,
						whenAge: gift.whenAge,
						givenOn: gift.givenOn
					})
					.from(gift)
					.innerJoin(contact, eq(gift.contactId, contact.id))
					.where(and(inArray(gift.stockItemId, [...stockItemIds]), giftVisibleTo(viewer, gift)))
					// Open pieces first, then the given ones by day, oldest first.
					.orderBy(sql`${gift.givenOn} IS NOT NULL`, asc(gift.givenOn), asc(gift.createdAt))
					.all()
					.map(({ stockItemId, whenKind, whenOn, whenAge, ...piece }) => ({
						...piece,
						stockItemId: stockItemId!,
						when: whenOfColumns({ whenKind, whenOn, whenAge })
					}))
			);
		}
	};
}
