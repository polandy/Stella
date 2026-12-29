import { and, eq, isNotNull, or } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import {
	childRecordVisibleTo,
	circlePhotoVisibleTo,
	stockItemVisibleTo
} from '../access/query-scoping';
import type { Viewer } from '../access/visibility';
import type { PhotoFile, PhotoFileReads, PhotoVariant } from '../domain/media/avatars';
import type * as schema from './schema';
import { circle, contact, giftStockItem, photo } from './schema';

// Drizzle adapter for which file `/media/[id]` serves, by the rule of the photo's owner so private media is never served to others (docs/dev/03 §3.7); a stock picture by its item alone.
export function createDrizzlePhotoFileReads(db: BunSQLiteDatabase<typeof schema>): PhotoFileReads {
	return {
		async getVisiblePhotoFile(
			viewer: Viewer,
			photoId: string,
			variant: PhotoVariant
		): Promise<PhotoFile | null> {
			const owner = { visibility: photo.visibility, createdBy: photo.createdBy };
			const row = db
				.select({
					filePath: photo.filePath,
					thumbPath: photo.thumbPath,
					viewPath: photo.viewPath,
					mime: photo.mime,
					visibility: photo.visibility,
					createdBy: photo.createdBy
				})
				.from(photo)
				.leftJoin(contact, eq(photo.contactId, contact.id))
				.leftJoin(circle, eq(photo.circleId, circle.id))
				.leftJoin(giftStockItem, eq(photo.giftStockItemId, giftStockItem.id))
				.where(
					and(
						eq(photo.id, photoId),
						or(
							and(isNotNull(photo.contactId), childRecordVisibleTo(viewer, owner)),
							and(isNotNull(photo.circleId), circlePhotoVisibleTo(viewer, owner)),
							and(isNotNull(photo.giftStockItemId), stockItemVisibleTo(viewer, giftStockItem))
						)
					)
				)
				.get();
			if (!row) return null;
			// A photo stored before there was a view (or small enough not to need one) is its own view.
			const path = { full: row.filePath, view: row.viewPath ?? row.filePath, thumb: row.thumbPath }[
				variant
			];
			return { path, mime: row.mime };
		}
	};
}
