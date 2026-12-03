import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { Linter } from 'eslint';
import commentStyle, { MAX_COMMENT_LENGTH } from '../eslint-rules/comment-style.js';

// The files holding a comment past `MAX_COMMENT_LENGTH` are listed in `comment-style-files.json` so ESLint lets them be; this checks the rule and keeps the list true and shrinking.

/** Only ever lowered: a shortened file is removed from the list and this drops with it. */
const BOUND = 124;

const { bound, files } = JSON.parse(readFileSync('comment-style-files.json', 'utf8')) as {
	bound: number;
	files: string[];
};

function messages(code: string): string[] {
	const linter = new Linter();
	return linter
		.verify(code, {
			plugins: { local: commentStyle },
			rules: { 'local/comment-style': 'error' }
		})
		.map((message) => message.messageId ?? message.message);
}

const holdsLongComment = (path: string) => messages(readFileSync(path, 'utf8')).length > 0;

describe('comment-style rule', () => {
	test('a block comment is reported, JSDoc and directives are not', () => {
		expect(messages('/* why */\nconst a = 1;')).toEqual(['block']);
		expect(messages('/** why */\nconst a = 1;')).toEqual([]);
		expect(messages('/* global foo */\nconst a = 1;')).toEqual([]);
		expect(messages('const a = 1; // why')).toEqual([]);
	});

	test('a line comment is reported past the length and not at it', () => {
		expect(messages(`// ${'x'.repeat(MAX_COMMENT_LENGTH)}\nconst a = 1;`)).toEqual([]);
		expect(messages(`// ${'x'.repeat(MAX_COMMENT_LENGTH + 1)}\nconst a = 1;`)).toEqual(['long']);
	});
});

describe('comment-style files', () => {
	test('the list holds no more than the fixed bound, and says so itself', () => {
		expect(files.length).toBeLessThanOrEqual(BOUND);
		expect(bound).toBe(files.length);
	});

	test('every listed file still exists and still breaks the rule', () => {
		const stale = files.filter((file) => {
			try {
				return !holdsLongComment(file);
			} catch {
				return true;
			}
		});
		expect(stale).toEqual([]);
	});

	test('the list is sorted and has no duplicates', () => {
		expect(files).toEqual([...new Set(files)].sort());
	});
});
