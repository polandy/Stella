import { resolve, sep } from 'node:path';

// The last gate between a stored path and the disk (docs/dev/04 §4.7): a caller forwarding a DB value must not reach outside MEDIA_DIR.

export class MediaPathOutsideError extends Error {
	constructor(path: string) {
		super(`Media path leaves the media directory: ${path}`);
		this.name = 'MediaPathOutsideError';
	}
}

/** Throws when it would leave `baseDir`. */
export function mediaFileIn(baseDir: string, path: string): string {
	const base = resolve(baseDir);
	const file = resolve(base, path);
	if (!file.startsWith(base + sep)) throw new MediaPathOutsideError(path);
	return file;
}
