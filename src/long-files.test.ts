import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// The files past the `max-lines` size are listed in `long-files.json` so ESLint lets them be; this keeps the list true and shrinking.

/** Only ever lowered: a split file is removed from the list and this drops with it. */
const BOUND = 22;
const MAX_LINES = 350;

const { bound, files } = JSON.parse(readFileSync('long-files.json', 'utf8')) as {
	bound: number;
	files: string[];
};

const lineCount = (path: string) => readFileSync(path, 'utf8').split('\n').length - 1;

function linted(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) return linted(path);
		const lintedKind = /\.(ts|svelte)$/.test(entry.name) && !entry.name.endsWith('.test.ts');
		return lintedKind ? [path] : [];
	});
}

describe('long files', () => {
	test('the list holds no more than the fixed bound, and says so itself', () => {
		expect(files.length).toBeLessThanOrEqual(BOUND);
		expect(bound).toBe(files.length);
	});

	test('every listed file still exists and is still past the size', () => {
		const stale = files.filter((file) => {
			try {
				return lineCount(file) <= MAX_LINES;
			} catch {
				return true;
			}
		});
		expect(stale).toEqual([]);
	});

	test('no file past the size is missing from the list', () => {
		const listed = new Set(files);
		const unlisted = linted('src').filter(
			(file) => lineCount(file) > MAX_LINES && !listed.has(file)
		);
		expect(unlisted).toEqual([]);
	});

	test('the list is sorted and has no duplicates', () => {
		expect(files).toEqual([...new Set(files)].sort());
	});
});
