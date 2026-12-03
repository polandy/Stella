import { describe, expect, it } from 'bun:test';
import { join } from 'node:path';

const repoRoot = join(import.meta.dir, '..');
const read = (path: string) => Bun.file(join(repoRoot, path)).text();

const pkg = JSON.parse(await read('package.json')) as {
	packageManager: string;
	dependencies: Record<string, string>;
	devDependencies: Record<string, string>;
};
const stack = await read('docs/dev/architecture/4.1-4.2-goals-and-stack.md');
const performance = await read('docs/dev/architecture/4.6-4.8-storage-security-performance.md');
const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };

describe('docs/dev/04 §4.2 stack facts match package.json', () => {
	it('names the adapter the project depends on, and no other', () => {
		const adapters = Object.keys(allDeps).filter((name) => /adapter-/.test(name));
		expect(adapters).toEqual(['@sveltejs/adapter-node']);
		expect(stack).toContain('`@sveltejs/adapter-node`');
		expect(stack).not.toContain('svelte-adapter-bun');
	});

	it('claims no sharp while it is not a dependency, and names it if it is', () => {
		const hasSharp = 'sharp' in allDeps;
		expect(/\bsharp\b/.test(performance + stack)).toBe(hasSharp);
	});

	it('states the SvelteKit major that is installed', () => {
		const major = allDeps['@sveltejs/kit'].split('.')[0];
		expect(stack).toContain(`**SvelteKit ${major}**`);
	});

	it('pins the Bun in the Dockerfile to the packageManager version', async () => {
		const dockerfile = await read('Dockerfile');
		const image = /^ARG BUN_VERSION=(.+)$/m.exec(dockerfile)?.[1];
		expect(`bun@${image}`).toBe(pkg.packageManager);
	});
});
