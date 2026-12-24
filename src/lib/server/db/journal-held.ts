import { eq } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { HeldEntry } from '../domain/journal/written';
import type * as schema from './schema';
import { journalEntry, journalImmichPhoto, photo } from './schema';

/** What an entry holds now, for its undo to weigh; the caller has found it. */
export function heldBy(
	db: Pick<BunSQLiteDatabase<typeof schema>, 'select'>,
	id: string
): HeldEntry {
	const text = db
		.select({
			subjectKey: journalEntry.subjectKey,
			title: journalEntry.title,
			body: journalEntry.body
		})
		.from(journalEntry)
		.where(eq(journalEntry.id, id))
		.get()!;
	const shape = { sizeBytes: photo.sizeBytes, width: photo.width, height: photo.height };
	const photos = db.select(shape).from(photo).where(eq(photo.journalEntryId, id)).all();
	const linked = db
		.select({ assetId: journalImmichPhoto.assetId })
		.from(journalImmichPhoto)
		.where(eq(journalImmichPhoto.journalEntryId, id))
		.all();
	return { ...text, photos, immichAssetIds: linked.map((row) => row.assetId) };
}
