import { describe, expect, it } from 'bun:test';
import { join } from 'node:path';

// The browser image and the test runner must be the same Playwright (docs/dev/08 §8.4).
const repoRoot = join(import.meta.dir, '..');

describe('the Playwright version', () => {
	it.each(['e2e/run.sh', 'scripts/icons/generate.sh'])(
		'is the one the browser image in %s carries',
		async (script) => {
			const pkg = (await Bun.file(join(repoRoot, 'package.json')).json()) as {
				devDependencies: Record<string, string>;
			};
			const text = await Bun.file(join(repoRoot, script)).text();
			const tag = /^IMAGE="mcr\.microsoft\.com\/playwright:v([\d.]+)-noble"$/m.exec(text)?.[1];
			expect(tag).toBe(pkg.devDependencies['@playwright/test']);
		}
	);
});
