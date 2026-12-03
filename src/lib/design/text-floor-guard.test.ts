import { describe, expect, it } from 'bun:test';
import { Glob } from 'bun';
import { readFileSync } from 'node:fs';

// No readable text is smaller than 12 px (docs/dev/05 §5.3); `text-xs` is the floor.

const BELOW_FLOOR = /\btext-\[(?:\d(?:\.\d+)?px|11px|10px|0\.[0-6]\d*rem|0\.6875rem)\]/;

describe('text size', () => {
	it('is never an arbitrary value under 12px in a component or route', () => {
		const found = [...new Glob('src/**/*.{svelte,ts}').scanSync()]
			.filter((file) => !file.endsWith('.test.ts'))
			.filter((file) => BELOW_FLOOR.test(readFileSync(file, 'utf8')))
			.map((file) => file);
		expect(found).toEqual([]);
	});

	it('flags what it is meant to flag', () => {
		for (const small of [
			'text-[11px]',
			'text-[10px]',
			'text-[9px]',
			'text-[0.625rem]',
			'text-[0.6875rem]'
		])
			expect(BELOW_FLOOR.test(small)).toBe(true);
		for (const fine of ['text-xs', 'text-[12px]', 'text-[13px]', 'text-[0.8125rem]'])
			expect(BELOW_FLOOR.test(fine)).toBe(false);
	});
});
