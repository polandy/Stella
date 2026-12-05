// Counts the type assertions the lint rules flag per file and keeps `eslint-rules/cast-baseline.json` shrinking (docs/dev/lint-rules.md#type-assertions).

import { readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { ESLint } from 'eslint';
import typeAssertions from './type-assertions.js';
import { type Counts } from '../src/lib/types-ratchet';

const root = join(import.meta.dir, '..');
const baselinePath = join(import.meta.dir, 'cast-baseline.json');

export type Baseline = { bound: { double: number; plain: number }; double: Counts; plain: Counts };

const DOUBLE = 'type-assertions/no-double-assertion';
const PLAIN = 'type-assertions/cast-needs-reason';

// Re-enables both rules everywhere they apply, so the baselined files are counted too.
const everywhere = [
	{
		files: ['src/**/*.{ts,js,svelte}', 'e2e/**/*.ts'],
		plugins: { 'type-assertions': typeAssertions },
		rules: { [DOUBLE]: 'error' as const }
	},
	{
		files: ['src/**/*.{ts,js,svelte}'],
		ignores: ['**/*.test.ts'],
		plugins: { 'type-assertions': typeAssertions },
		rules: { [PLAIN]: 'warn' as const }
	}
];

export async function countCasts(): Promise<{ double: Counts; plain: Counts }> {
	const eslint = new ESLint({ cwd: root, overrideConfig: everywhere });
	const results = await eslint.lintFiles(['src', 'e2e']);
	const found = { double: {} as Counts, plain: {} as Counts };
	for (const result of results) {
		const file = relative(root, result.filePath).split('\\').join('/');
		for (const message of result.messages) {
			const kind = message.ruleId === DOUBLE ? 'double' : message.ruleId === PLAIN ? 'plain' : null;
			if (kind) found[kind][file] = (found[kind][file] ?? 0) + 1;
		}
	}
	return found;
}

export function readBaseline(): Baseline {
	return JSON.parse(readFileSync(baselinePath, 'utf8')) as Baseline;
}

const sorted = (counts: Counts): Counts =>
	Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
const total = (counts: Counts) => Object.values(counts).reduce((sum, n) => sum + n, 0);

if (import.meta.main && process.argv.includes('--update')) {
	const { double, plain } = await countCasts();
	const next: Baseline = {
		bound: { double: total(double), plain: total(plain) },
		double: sorted(double),
		plain: sorted(plain)
	};
	writeFileSync(baselinePath, `${JSON.stringify(next, null, '\t')}\n`);
	console.log(`cast-baseline.json: ${next.bound.double} double, ${next.bound.plain} plain`);
}
