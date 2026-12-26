import { afterAll, describe, expect, it } from 'bun:test';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runWithFileSizeLimit } from '../testing/file-size-limit';
import { createFileMediaStore } from './file-store';
import { MediaPathOutsideError } from './media-path';
import { createFileMediaStreamSource } from './file-stream-source';

// Over a real temp directory: null for a missing path, delete never throws.

const dirs: string[] = [];
async function freshDir() {
	const dir = await mkdtemp(join(tmpdir(), 'stella-media-'));
	dirs.push(dir);
	return dir;
}

async function freshStore() {
	return createFileMediaStore(await freshDir());
}

afterAll(async () => {
	await Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true })));
});

describe('createFileMediaStore', () => {
	it('writes and reads back the same bytes', async () => {
		const store = await freshStore();
		const bytes = new Uint8Array([1, 2, 3, 4, 5]);
		const path = await store.put('a.jpg', bytes);
		expect(path).toBe('a.jpg');
		expect(await store.read('a.jpg')).toEqual(bytes);
	});

	it('keeps nothing of a file whose write was cut off', async () => {
		const dir = await freshDir();
		const cutOff = runWithFileSizeLimit(`
			import { createFileMediaStore } from ${JSON.stringify(join(import.meta.dir, 'file-store.ts'))};
			await createFileMediaStore(${JSON.stringify(dir)})
				.put('a.jpg', new Uint8Array(2_000_000))
				.catch((err) => console.log(err.code));
		`);
		expect(cutOff).toEqual({ exitCode: 0, output: 'EFBIG' });

		expect(await createFileMediaStore(dir).read('a.jpg')).toBeNull();
		expect(await readdir(dir)).toEqual([]);
	});

	it('leaves only the finished file in the folder', async () => {
		const dir = await freshDir();
		await createFileMediaStore(dir).put('a.jpg', new Uint8Array([1]));
		expect(await readdir(dir)).toEqual(['a.jpg']);
	});

	it('returns null for a missing file', async () => {
		const store = await freshStore();
		expect(await store.read('missing.jpg')).toBeNull();
	});

	it('deletes a file (and is a no-op when already gone)', async () => {
		const store = await freshStore();
		await store.put('b.jpg', new Uint8Array([9]));
		await store.delete('b.jpg');
		expect(await store.read('b.jpg')).toBeNull();
		await store.delete('b.jpg');
	});

	it('keeps a nested key inside the media directory', async () => {
		const store = await freshStore();
		await store.put('thumbs/d.jpg', new Uint8Array([4]));
		expect(await store.read('thumbs/d.jpg')).toEqual(new Uint8Array([4]));
	});

	it('refuses a path that leaves the media directory, on every operation', async () => {
		const store = await freshStore();
		for (const path of ['../outside.jpg', 'thumbs/../../outside.jpg', '/etc/passwd']) {
			await expect(store.put(path, new Uint8Array([1]))).rejects.toThrow(MediaPathOutsideError);
			await expect(store.read(path)).rejects.toThrow(MediaPathOutsideError);
			await expect(store.delete(path)).rejects.toThrow(MediaPathOutsideError);
		}
	});
});

describe('createFileMediaStreamSource', () => {
	it('opens a file the store wrote, to be streamed without reading it into memory first', async () => {
		const dir = await freshDir();
		const bytes = new Uint8Array([7, 8, 9]);
		await createFileMediaStore(dir).put('c.jpg', bytes);
		const opened = await createFileMediaStreamSource(dir).open('c.jpg');
		expect(opened?.size).toBe(3);
		expect(new Uint8Array(await new Response(opened!.body).arrayBuffer())).toEqual(bytes);
	});

	it('opens nothing for a missing file', async () => {
		const source = createFileMediaStreamSource(await freshDir());
		expect(await source.open('missing.jpg')).toBeNull();
	});

	it('refuses a path that leaves the media directory', async () => {
		const source = createFileMediaStreamSource(await freshDir());
		await expect(source.open('../outside.jpg')).rejects.toThrow(MediaPathOutsideError);
	});
});
