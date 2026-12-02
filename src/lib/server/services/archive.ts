import type { Database } from 'bun:sqlite';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { Clock } from '../clock';
import { createDrizzleArchiveRepository } from '../db/archive-repository';
import { createDrizzleContactReviewWriter } from '../db/contact-review-writer';
import { createDrizzleContactSourceRepository } from '../db/contact-source-repository';
import { createDrizzleImportRepository } from '../db/import-repository';
import { createDrizzleRestoreRepository } from '../db/restore-repository';
import type * as schema from '../db/schema';
import type { ArchiveDeps } from '../domain/archive/archive';
import type { ImportArchiveDeps } from '../domain/archive/import';
import type { ImportDeps } from '../domain/import/apply';
import type { ContactReviewDeps } from '../domain/import/contact-review';
import type { ReviewViewDeps } from '../domain/import/review-view';
import type { MediaStore } from '../domain/media/avatars';
import { activityWording } from '../i18n/activity-wording';
import type { IdGenerator } from '../id';

// The `archive` context (docs/dev/08 §8.3): archive export and restore, the Monica import and the address-book review (docs/dev/02 §2.15, §2.16); only use-case `deps`, no repository.
export interface ArchiveServices {
	/** Exporting the household as one archive (docs/dev/02 §2.15). */
	archiveDeps: ArchiveDeps;
	/** Restoring a household from an archive, its images into the one media store. */
	importArchiveDeps: ImportArchiveDeps;
	/** The Monica import (docs/dev/02 §2.16); the wizard is the only caller. */
	importDeps: ImportDeps;
	/** The matching review of another address book's vCard: what it asks (docs/dev/02 §2.16). */
	reviewViewDeps: ReviewViewDeps;
	/** … and applying the answers. */
	contactReviewDeps: ContactReviewDeps;
}

export interface ArchiveWiring {
	db: BunSQLiteDatabase<typeof schema>;
	/** The raw handle: export and restore build statements from a table list, not the typed schema. */
	sqlite: Database;
	clock: Clock;
	ids: IdGenerator;
	/** The media context's store, which a restore writes the archive's images into. */
	media: MediaStore;
	/** The gifts context's conversion, run after a restore on what an older archive held. */
	convertHeldGifts: ImportArchiveDeps['convertHeldGifts'];
}

export function createArchiveServices({
	db,
	sqlite,
	clock,
	ids,
	media,
	convertHeldGifts
}: ArchiveWiring): ArchiveServices {
	const sources = createDrizzleContactSourceRepository(db);
	return {
		archiveDeps: { archive: createDrizzleArchiveRepository(db, sqlite), ids, clock },
		importArchiveDeps: {
			restore: createDrizzleRestoreRepository(db, sqlite, activityWording, ids),
			media,
			ids,
			clock,
			convertHeldGifts
		},
		importDeps: { importer: createDrizzleImportRepository(db), clock },
		reviewViewDeps: { sources },
		contactReviewDeps: {
			sources,
			writer: createDrizzleContactReviewWriter(db, activityWording),
			clock,
			ids
		}
	};
}
