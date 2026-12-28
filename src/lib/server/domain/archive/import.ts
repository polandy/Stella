import { phrase } from '../../../i18n/phrase';
import type { Clock } from '../../clock';
import type { IdGenerator } from '../../id';
import { activityRecord, type ActivityOf } from '../activity/activity';
import type { Locale } from '../../../i18n/locales';
import type { HeldGiftsReport } from '../gifts/held-gifts';
import { sniffImageMime, type MediaStore } from '../media/avatars';
import { DOCUMENT_ENTRY, MEDIA_PREFIX, isSafeMediaPath } from './archive';
import { ArchiveFormatError, planRestore, type RestorePlan, type RestoreTarget } from './restore';
import type { RestoreWarning } from './restore-context';

// Admin-only, as the export, and logged; adds what is missing and never overwrites, so importing the same archive twice is a no-op (docs/dev/04 §4.9).

/** An archive taken apart: the one document, and the image files that came with it. */
export interface ArchiveFile {
	documentText: string;
	/** Media keyed the way the database names them, i.e. without the `media/` prefix. */
	media: Map<string, Uint8Array>;
}

/** What became of the rows of one table. */
export interface TableOutcome {
	added: number;
	/** Rows left alone because they — or a row in their place — were already here. */
	skipped: number;
	/** Rows left out because something they point at is not here: the person, the entry. */
	withoutParent: number;
}

export type RestoreCounts = Record<string, TableOutcome>;

/** `applyRestore` is one transaction: the whole plan lands or none of it does. */
export interface RestoreRepository {
	/** What the installation already has, so the plan can be fitted into it. */
	readTarget(
		householdId: string
	): Promise<Omit<RestoreTarget, 'householdId' | 'actorId' | 'locale'>>;
	/** Writes the plan and, in the same transaction, the log line `trail` builds from the counts (ADR-048). */
	applyRestore(
		plan: RestorePlan,
		trail: (counts: RestoreCounts) => ActivityOf<'archive.restored'>
	): Promise<RestoreCounts>;
}

export interface ImportArchiveDeps {
	restore: RestoreRepository;
	media: Pick<MediaStore, 'read' | 'put'>;
	clock: Clock;
	ids: IdGenerator;
	/** Makes gift records of the gift notes and touchpoints an older archive brings, as every start does (docs/dev/02 §2.25.4). */
	convertHeldGifts: () => Promise<HeldGiftsReport>;
}

/** What the admin is told afterwards. Nothing here is guessed; it is what was written. */
export interface ImportReport {
	/** The household the archive came from — a name, never used to match anything. */
	household: string;
	exportedAt: string | null;
	added: Record<string, number>;
	skipped: Record<string, number>;
	/** `notStored`: images the archive carried that the media store would not take. */
	media: { stored: number; alreadyThere: number; missing: number; notStored: number };
	warnings: RestoreWarning[];
}

/** One file in an archive, however it was unpacked. */
interface ArchiveEntry {
	name: string;
	bytes: Uint8Array;
}

/** The document and images of an unpacked archive, other files ignored; an unsafe media path or a non-image file is refused, never cleaned up. */
export function splitArchive(entries: readonly ArchiveEntry[]): ArchiveFile {
	let documentText: string | null = null;
	const media = new Map<string, Uint8Array>();

	for (const entry of entries) {
		if (entry.name === DOCUMENT_ENTRY) {
			documentText = new TextDecoder().decode(entry.bytes);
			continue;
		}
		if (!entry.name.startsWith(MEDIA_PREFIX)) continue;
		const key = entry.name.slice(MEDIA_PREFIX.length);
		if (!isSafeMediaPath(key)) {
			throw new ArchiveFormatError(phrase('archive.error.unusableFileName', { name: entry.name }));
		}
		// Same sniffer as an upload: a file that is no jpeg/png/webp never reaches the media store.
		if (sniffImageMime(entry.bytes) === null) {
			throw new ArchiveFormatError(phrase('archive.error.notAnImage', { name: entry.name }));
		}
		media.set(key, entry.bytes);
	}

	if (documentText === null) {
		throw new ArchiveFormatError(phrase('archive.error.noDocument', { document: DOCUMENT_ENTRY }));
	}
	return { documentText, media };
}

/** Plans against what is here, writes it in one transaction, adds the missing images and leaves a trail. */
export async function importArchive(
	deps: ImportArchiveDeps,
	actor: { userId: string; householdId: string },
	file: ArchiveFile,
	/** The language of the member running the restore, which its log line is written in. */
	locale: Locale
): Promise<ImportReport> {
	const known = await deps.restore.readTarget(actor.householdId);
	const plan = planRestore(deps, Bun.YAML.parse(file.documentText), {
		householdId: actor.householdId,
		actorId: actor.userId,
		locale,
		...known
	});

	const counts = await deps.restore.applyRestore(plan, (written) =>
		activityRecord(
			deps,
			{ id: actor.userId, householdId: actor.householdId },
			{
				kind: 'archive.restored',
				people: written.contact?.added ?? 0,
				household: plan.household,
				locale
			}
		)
	);
	// The rows and log line are in: later failures are reported, not thrown, except the gift conversion, which throws loudly (a bug, not a full disk) and is retried at every start.
	const converted = await deps.convertHeldGifts();
	const added: Record<string, number> = {};
	const skipped: Record<string, number> = {};
	const warnings = [...plan.warnings];
	for (const [table, outcome] of Object.entries(counts)) {
		added[table] = outcome.added;
		skipped[table] = outcome.skipped;
		if (outcome.withoutParent > 0) {
			warnings.push({ code: 'rowsWithoutParent', table, count: outcome.withoutParent });
		}
	}

	// Images only after the rows: files without rows are litter; an image already here is left alone.
	const media = { stored: 0, alreadyThere: 0, missing: 0, notStored: 0 };
	for (const path of plan.mediaPaths) {
		const bytes = file.media.get(path);
		try {
			if ((await deps.media.read(path)) !== null) {
				media.alreadyThere++;
				continue;
			}
			if (!bytes) {
				media.missing++;
				continue;
			}
			await deps.media.put(path, bytes);
			media.stored++;
		} catch {
			// Disk full or unwritable: the row shows as missing, and importing again once there is room adds the file.
			media.notStored++;
		}
	}
	if (media.missing > 0) {
		warnings.push({ code: 'imagesMissing', count: media.missing });
	}
	if (media.notStored > 0) {
		warnings.push({ code: 'imagesNotStored', count: media.notStored });
	}
	if (converted.giftsWritten > 0) {
		warnings.push({ code: 'giftsConverted', count: converted.giftsWritten });
	}

	return {
		household: plan.household,
		exportedAt: plan.exportedAt,
		added,
		skipped,
		media,
		warnings
	};
}
