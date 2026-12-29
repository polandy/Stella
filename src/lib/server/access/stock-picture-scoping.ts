import { and, eq, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import { alias, QueryBuilder } from 'drizzle-orm/sqlite-core';
import { giftStockItem, photo } from '../db/schema';
import { qualified, stockItemVisibleTo } from './query-scoping';
import type { Viewer } from './visibility';

/** The id of the picture of the stock item `stockItemId` names, where the viewer may see that item; null otherwise. */
export function stockPhotoVisibleTo(viewer: Viewer, stockItemId: AnyColumn): SQL<string | null> {
	const item = alias(giftStockItem, 'shown_stock_item');
	const picture = new QueryBuilder()
		.select({ id: photo.id })
		.from(photo)
		.innerJoin(item, eq(item.id, photo.giftStockItemId))
		.where(and(eq(item.id, qualified(stockItemId)), stockItemVisibleTo(viewer, item)));
	return sql<string | null>`(${picture})`;
}
