// Type-checks with the stricter flags of tsconfig.strict.json and compares the per-file error counts to types-baseline.json (docs/dev/08 §8.2).

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { compareToBaseline, countErrors, type Counts } from '../src/lib/types-ratchet';

const root = join(import.meta.dir, '..');
const baselinePath = join(root, 'types-baseline.json');
const update = process.argv.includes('--update');

const run = Bun.spawnSync(
	['bunx', 'svelte-check', '--tsconfig', './tsconfig.strict.json', '--output', 'machine'],
	{ cwd: root, stdout: 'pipe', stderr: 'pipe' }
);
const output = run.stdout.toString();
if (!output.includes(' COMPLETED ')) {
	console.error(`svelte-check did not finish:\n${output}${run.stderr.toString()}`);
	process.exit(2);
}
const current = countErrors(output);

const sorted = (counts: Counts): Counts =>
	Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));

if (update) {
	writeFileSync(baselinePath, `${JSON.stringify(sorted(current), null, '\t')}\n`);
	console.log(`types-baseline.json: ${Object.keys(current).length} files`);
	process.exit(0);
}

const baseline: Counts = existsSync(baselinePath)
	? JSON.parse(readFileSync(baselinePath, 'utf8'))
	: {};
const { regressions, stale } = compareToBaseline(baseline, current);

for (const line of regressions) console.error(`regression  ${line}`);
for (const line of stale) console.error(`stale       ${line}`);
if (regressions.length > 0) {
	console.error(
		'\nFix the new errors; the strict flags are noUncheckedIndexedAccess and exactOptionalPropertyTypes.'
	);
}
if (stale.length > 0) {
	console.error(
		'\nFewer errors than the baseline: run `bun run types:ratchet --update` and commit it.'
	);
}
process.exit(regressions.length + stale.length > 0 ? 1 : 0);
