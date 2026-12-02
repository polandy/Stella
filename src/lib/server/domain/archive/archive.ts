import type { Clock } from '../../clock';
import type { IdGenerator } from '../../id';
import { activityRecord, type ActivityOf } from '../activity/activity';
import { buildArchiveDocument, type ArchiveDocument } from './document';

// A full backup, other members' private records included (docs/dev/02 §2.10), so exporting is admin-only and logged (docs/dev/04 §4.9).

/** The one text file in the archive; everything else beside it is an image. */
export const DOCUMENT_ENTRY = 'household.yaml';

const YAML_INDENT = 2;

/** Block style, not `Bun.YAML.stringify`'s default flow style: a 23 KB single line is valid YAML but unreadable. */
export function serialiseDocument(document: ArchiveDocument): string {
	return Bun.YAML.stringify(document, null, YAML_INDENT);
}

export const MEDIA_PREFIX = 'media/';

/** A media path the archive refuses to carry. */
export class UnsafeMediaPathError extends Error {
	constructor(path: string) {
		super(`"${path}" is not a media path this archive can carry.`);
		this.name = 'UnsafeMediaPathError';
	}
}

/** One table's rows, exactly as they are stored. */
export type TableRows = Record<string, unknown>[];

/** Everything the household owns, as the repository read it. */
export interface HouseholdSnapshot {
	householdName: string;
	/** Table name → its rows, for every table the export covers. */
	tables: Record<string, TableRows>;
	/** Relative media keys (`photo.file_path` / `thumb_path`), deduplicated. */
	mediaPaths: string[];
}

/** Whether a media key stays inside the media directory; keys travel both ways, so unsafe ones are rejected, never sanitised. */
export function isSafeMediaPath(path: string): boolean {
	return (
		path.length > 0 &&
		!path.startsWith('/') &&
		!path.includes('\\') &&
		!path.split('/').some((segment) => segment === '..' || segment === '.' || segment === '')
	);
}

/** The entry name for a media file, or a refusal if the key is not one we can carry. */
export function mediaEntryName(path: string): string {
	if (!isSafeMediaPath(path)) throw new UnsafeMediaPathError(path);
	return MEDIA_PREFIX + path;
}

/** Lowercase, hyphenated, ASCII — a household name that survives every filesystem. */
function slug(name: string): string {
	const s = name
		.normalize('NFKD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');
	return s.length > 0 ? s : 'household';
}

/** What the browser saves it as: `stella-<household>-<day>.tar`. */
export function archiveFileName(householdName: string, exportedAt: number): string {
	const day = new Date(exportedAt).toISOString().slice(0, 10);
	return `stella-${slug(householdName)}-${day}.tar`;
}

export interface ArchiveRepository {
	readHousehold(householdId: string): Promise<HouseholdSnapshot>;
	/** Records that an export happened, so the household can see it in the stream. */
	recordExport(entry: ActivityOf<'archive.exported'>): Promise<void>;
}

export interface ArchiveDeps {
	archive: ArchiveRepository;
	clock: Clock;
	ids: IdGenerator;
}

export interface ExportedArchive {
	fileName: string;
	/** The whole household as one readable document; the caller writes it as YAML. */
	document: ArchiveDocument;
	/** The image files to put beside it, as relative media keys. */
	mediaPaths: string[];
	/** The instant the archive was taken (epoch ms), so its files carry the same time. */
	exportedAt: number;
}

/** Reads the household and describes the archive, names the file and leaves the trail; the caller streams the bytes. */
export async function exportHousehold(
	deps: ArchiveDeps,
	actor: { userId: string; householdId: string }
): Promise<ExportedArchive> {
	const snapshot = await deps.archive.readHousehold(actor.householdId);
	const exportedAt = deps.clock.now();
	const document = buildArchiveDocument(snapshot, exportedAt);

	await deps.archive.recordExport(
		activityRecord(
			deps,
			{ id: actor.userId, householdId: actor.householdId },
			{ kind: 'archive.exported', people: document.counts.contact ?? 0 },
			exportedAt
		)
	);

	return {
		fileName: archiveFileName(snapshot.householdName, exportedAt),
		document,
		mediaPaths: snapshot.mediaPaths,
		exportedAt
	};
}

/** One thing the archive is made of: the document, or one image. */
export type ArchivePlanEntry =
	{ name: typeof DOCUMENT_ENTRY; kind: 'document' } | { name: string; kind: 'media'; path: string };

/** Names every entry before a byte is written; one the archive cannot carry fails here, as once the response is on its way, a failure leaves a truncated file that looks like a backup. */
export function planArchive(mediaPaths: readonly string[]): ArchivePlanEntry[] {
	return [
		{ name: DOCUMENT_ENTRY, kind: 'document' },
		...mediaPaths.map((path): ArchivePlanEntry => ({
			name: mediaEntryName(path),
			kind: 'media',
			path
		}))
	];
}

/** What assembling the archive needs from the world: the text, the bytes, and somewhere to complain. */
export interface ArchiveSource {
	documentText: string;
	read(path: string): Promise<Uint8Array | null>;
	/** Called for an image the database knows about and the disk does not. */
	onMissing(path: string): void;
}

/** The entries in order, read one at a time; an image missing on disk is skipped and reported, not fatal. */
export async function* archiveEntries(
	plan: readonly ArchivePlanEntry[],
	source: ArchiveSource
): AsyncGenerator<{ name: string; bytes: Uint8Array }> {
	for (const entry of plan) {
		if (entry.kind === 'document') {
			yield { name: entry.name, bytes: new TextEncoder().encode(source.documentText) };
			continue;
		}
		const bytes = await source.read(entry.path);
		if (!bytes) {
			source.onMissing(entry.path);
			continue;
		}
		yield { name: entry.name, bytes };
	}
}
