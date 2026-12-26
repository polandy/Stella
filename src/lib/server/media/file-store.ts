import { rename, rm } from 'node:fs/promises';
import type { MediaStore } from '../domain/media/avatars';
import { mediaFileIn } from './media-path';

// Filesystem `MediaStore` over MEDIA_DIR (docs/dev/04 §4.6): the DB holds relative keys so the volume can move; serving is `file-stream-source.ts`.
export function createFileMediaStore(baseDir: string): MediaStore {
	const resolve = (path: string) => mediaFileIn(baseDir, path);

	return {
		async put(key: string, bytes: Uint8Array): Promise<string> {
			const target = resolve(key);
			const partial = `${target}.${crypto.randomUUID()}.partial`;
			try {
				await Bun.write(partial, bytes);
				await rename(partial, target);
			} catch (err) {
				await rm(partial, { force: true });
				throw err;
			}
			return key;
		},

		async read(path: string): Promise<Uint8Array | null> {
			const file = Bun.file(resolve(path));
			if (!(await file.exists())) return null;
			return new Uint8Array(await file.arrayBuffer());
		},

		async delete(path: string): Promise<void> {
			await rm(resolve(path), { force: true });
		}
	};
}
