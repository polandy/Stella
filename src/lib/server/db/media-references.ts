import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type * as schema from './schema';
import { photo } from './schema';

/** Every file key a photo row names (full size, thumbnail, 1600 px rendition); the one place that knows which columns point into `MEDIA_DIR`. */
export function createDrizzleMediaReferences(db: BunSQLiteDatabase<typeof schema>) {
	return {
		async referencedKeys(): Promise<string[]> {
			const rows = db
				.select({ file: photo.filePath, thumb: photo.thumbPath, view: photo.viewPath })
				.from(photo)
				.all();
			return rows.flatMap((row) => [row.file, row.thumb, row.view]).filter((key) => key !== null);
		}
	};
}
