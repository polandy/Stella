import { describe, expect, it } from 'bun:test';
import { QUICK_TITLE_LIMIT, cutForRow } from './quick-text';

describe('cutForRow', () => {
	it('keeps a text at the limit whole', () => {
		const text = 'a'.repeat(QUICK_TITLE_LIMIT);
		expect(cutForRow(text)).toBe(text);
	});

	it('cuts a longer text to the limit and marks the cut', () => {
		expect(cutForRow('a'.repeat(QUICK_TITLE_LIMIT + 1))).toBe(`${'a'.repeat(QUICK_TITLE_LIMIT)}…`);
	});

	it('does not split a letter made of two code units', () => {
		const text = '😀'.repeat(QUICK_TITLE_LIMIT + 1);
		expect(cutForRow(text)).toBe(`${'😀'.repeat(QUICK_TITLE_LIMIT)}…`);
	});

	it('cuts at the limit counted in letters, not at a trailing space', () => {
		expect(cutForRow(`${'a'.repeat(QUICK_TITLE_LIMIT - 1)} bcd`)).toBe(
			`${'a'.repeat(QUICK_TITLE_LIMIT - 1)} …`
		);
	});
});
