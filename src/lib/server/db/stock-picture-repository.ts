import { and, eq } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { StockPictureStore } from '../domain/gifts/stock-picture';
import type * as schema from './schema';
import { giftStockItem, photo } from './schema';

// Drizzle adapter for StockPictureStore (docs/dev/02 §2.25.17): the unique `gift_stock_item_id` holds an item to one picture.

export function createDrizzleStockPictureStore(
	db: BunSQLiteDatabase<typeof schema>
): StockPictureStore {
	const pictureOf = (householdId: string, stockItemId: string) =>
		and(eq(photo.giftStockItemId, stockItemId), eq(photo.householdId, householdId));

	/** Deletes the row and answers its file. */
	const take = (tx: Pick<typeof db, 'delete'>, householdId: string, stockItemId: string) =>
		tx
			.delete(photo)
			.where(pictureOf(householdId, stockItemId))
			.returning({ filePath: photo.filePath })
			.get()?.filePath ?? null;

	return {
		async put({ stockItemId, filePath, ...picture }, onlyIfNone) {
			const { householdId } = picture;
			return db.transaction((tx) => {
				const item = tx
					.select({ visibility: giftStockItem.visibility })
					.from(giftStockItem)
					.where(and(eq(giftStockItem.id, stockItemId), eq(giftStockItem.householdId, householdId)))
					.get();
				if (!item) return null;
				const there = tx
					.select({ id: photo.id })
					.from(photo)
					.where(pictureOf(householdId, stockItemId))
					.get();
				if (there && onlyIfNone) return { photoId: there.id, unused: filePath };
				const unused = take(tx, householdId, stockItemId);
				tx.insert(photo)
					.values({
						...picture,
						giftStockItemId: stockItemId,
						visibility: item.visibility,
						filePath,
						thumbPath: filePath
					})
					.run();
				return { photoId: picture.id, unused };
			});
		},

		async remove(householdId, stockItemId) {
			return take(db, householdId, stockItemId);
		}
	};
}
