import { readdir, stat } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import type { StoredFile } from '../domain/media/reconcile';

/** Every file under `baseDir` with its modification time; an absent directory holds none. */
export async function listMediaFiles(baseDir: string): Promise<StoredFile[]> {
	let names: string[];
	try {
		names = await readdir(baseDir, { recursive: true });
	} catch (err) {
		if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
		throw err;
	}
	const files: StoredFile[] = [];
	for (const name of names) {
		const info = await stat(join(baseDir, name));
		if (info.isFile()) {
			files.push({
				key: relative(baseDir, join(baseDir, name)).split(sep).join('/'),
				modifiedAt: info.mtimeMs
			});
		}
	}
	return files;
}
