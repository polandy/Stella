import { describe, expect, it } from 'bun:test';
import { Glob } from 'bun';
import { readFileSync } from 'node:fs';

// Every page of the app shell takes one of the two width tokens (docs/dev/05 §5.5); none spells its own.

describe('page widths', () => {
	it('are max-w-reading or max-w-working on every app page that caps its <main>', () => {
		const found = [...new Glob('src/routes/(app)/**/+page.svelte').scanSync()].flatMap((file) =>
			[...readFileSync(file, 'utf8').matchAll(/<main\b[^>]*>|^\s*class="mx-auto[^"]*"/gm)]
				.map((m) => m[0])
				.filter((tag) => /max-w-/.test(tag) && !/max-w-(reading|working)\b/.test(tag))
				.map((tag) => `${file}: ${tag.trim()}`)
		);
		expect(found).toEqual([]);
	});

	it('flags a hand-picked width', () => {
		const spelled = '<main class="mx-auto max-w-lg">';
		expect(/max-w-/.test(spelled) && !/max-w-(reading|working)\b/.test(spelled)).toBe(true);
	});
});
