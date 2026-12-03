import { describe, expect, it } from 'bun:test';
import { Glob } from 'bun';
import { readFileSync } from 'node:fs';

// Module edges that stay closed (docs/dev/04 §4.3): the domain does not know the adapters, and the palette does not know its features.

const IMPORT = /\bfrom\s+['"]([^'"]+)['"]/g;

function importsOf(pattern: string, forbidden: RegExp): string[] {
	const found: string[] = [];
	const paths = [...new Glob(pattern).scanSync('.')];
	if (paths.length === 0) throw new Error(`${pattern} matches no file.`);
	for (const path of paths) {
		if (/\.(test|fixture)\.ts$/.test(path) || path.includes('/testing/')) continue;
		for (const [, specifier] of readFileSync(path, 'utf8').matchAll(IMPORT)) {
			if (forbidden.test(specifier!)) found.push(`${path} -> ${specifier}`);
		}
	}
	return found;
}

describe('src/lib/server/domain', () => {
	it('imports nothing from auth, db or services', () => {
		expect(importsOf('src/lib/server/domain/**/*.ts', /\/(auth|db|services)\//)).toEqual([]);
	});
});

describe('the command palette', () => {
	it('imports no feature module: they fill it through the registry', () => {
		const features = /#lib\/(gifts|todos|plans|memories|assistant|people\/sections)/;
		expect(
			importsOf('src/lib/ui/{command-palette,palette-registry,palette-core}.ts', features)
		).toEqual([]);
	});

	it('is imported by no feature module', () => {
		const palette = /(command-palette|palette-registry)/;
		const edges = ['gifts', 'todos', 'plans', 'memories', 'assistant'].flatMap((folder) =>
			importsOf(`src/lib/${folder}/**/*.ts`, palette).filter(
				(edge) => !edge.includes('/palette.ts')
			)
		);
		expect(edges).toEqual([]);
	});
});
