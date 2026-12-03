import type { Clock } from '../../clock';

// Files and rows are written file first, row second (docs/dev/04 §4.6): a crash between the two leaves an orphan file, never a row without its file. Reconcile removes such orphans and reports rows whose file is gone.

/** A file younger than this may belong to an upload still writing its row. */
export const ORPHAN_GRACE_MS = 24 * 60 * 60 * 1000;

export interface StoredFile {
	/** Relative to `MEDIA_DIR`, `/`-separated, as the rows keep it. */
	key: string;
	modifiedAt: number;
}

export interface ReconcileDeps {
	clock: Clock;
	files(): Promise<StoredFile[]>;
	/** Every key a row points at. */
	referencedKeys(): Promise<string[]>;
	remove(key: string): Promise<void>;
}

export interface ReconcileReport {
	/** Files without a row, older than the grace period, now deleted. */
	removed: string[];
	/** Keys a row names that have no file; left for the operator to restore from a backup. */
	missing: string[];
}

export async function reconcileMedia(deps: ReconcileDeps): Promise<ReconcileReport> {
	const [files, referenced] = await Promise.all([deps.files(), deps.referencedKeys()]);
	const wanted = new Set(referenced);
	const onDisk = new Set(files.map((file) => file.key));
	const cutoff = deps.clock.now() - ORPHAN_GRACE_MS;

	const orphans = files
		.filter((file) => !wanted.has(file.key) && file.modifiedAt < cutoff)
		.map((file) => file.key)
		.sort();
	for (const key of orphans) await deps.remove(key);

	const missing = [...wanted].filter((key) => !onDisk.has(key)).sort();
	return { removed: orphans, missing };
}
