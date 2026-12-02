import { mkdir, readdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { ulid } from 'ulid';

// The dump waits on disk under an opaque token between preview and confirm (docs/dev/02 §2.16); photo uploads reuse it; abandoned ones are pruned when the next is staged.

/** How long an abandoned dump may linger before the next staging prunes it. */
export const STAGED_DUMP_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** A ULID, so a token can never name a path. */
const TOKEN = /^[0-9A-HJKMNP-TV-Z]{26}$/;

const pathOf = (dir: string, token: string) => join(dir, `${token}.sql`);

/** Returns the token that finds it again. */
export async function stageDump(dir: string, text: string): Promise<string> {
	await mkdir(dir, { recursive: true });
	const token = ulid();
	await Bun.write(pathOf(dir, token), text);
	return token;
}

/** Null when there is none (expired, finished, or forged). */
export async function readStagedDump(dir: string, token: string): Promise<string | null> {
	if (!TOKEN.test(token)) return null;
	const file = Bun.file(pathOf(dir, token));
	return (await file.exists()) ? file.text() : null;
}

export async function discardStagedDump(dir: string, token: string): Promise<void> {
	if (!TOKEN.test(token)) return;
	await rm(pathOf(dir, token), { force: true });
}

/** Older than `maxAgeMs` at `now` (epoch ms); returns how many went. */
export async function pruneStagedDumps(
	dir: string,
	maxAgeMs: number,
	now: number
): Promise<number> {
	let removed = 0;
	let names: string[];
	try {
		names = await readdir(dir);
	} catch {
		return 0;
	}
	const cutoff = now - maxAgeMs;
	for (const name of names) {
		if (!name.endsWith('.sql')) continue;
		const path = join(dir, name);
		const info = await stat(path);
		if (info.mtimeMs < cutoff) {
			await rm(path, { force: true });
			removed++;
		}
	}
	return removed;
}
