import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdir, mkdtemp, rm, symlink, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { listMediaFiles } from './file-lister';

let dir: string;
beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), 'stella-lister-'));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

describe('listMediaFiles', () => {
	it('lists files with their keys and times, nested ones with a slash, directories not at all', async () => {
		await writeFile(join(dir, 'a.jpg'), 'x');
		await mkdir(join(dir, 'sub'));
		await writeFile(join(dir, 'sub', 'b.jpg'), 'y');
		const old = new Date('2026-01-01T00:00:00Z');
		await utimes(join(dir, 'a.jpg'), old, old);

		const files = (await listMediaFiles(dir)).sort((a, b) => a.key.localeCompare(b.key));
		expect(files.map((f) => f.key)).toEqual(['a.jpg', 'sub/b.jpg']);
		expect(files[0].modifiedAt).toBe(old.getTime());
	});

	it('skips a dangling symlink instead of failing the listing', async () => {
		await writeFile(join(dir, 'a.jpg'), 'x');
		await symlink(join(dir, 'nowhere'), join(dir, 'dangling.jpg'));

		expect((await listMediaFiles(dir)).map((f) => f.key)).toEqual(['a.jpg']);
	});

	it('finds nothing in a directory that does not exist yet', async () => {
		expect(await listMediaFiles(join(dir, 'missing'))).toEqual([]);
	});
});
