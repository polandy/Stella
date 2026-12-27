// Fails on a source line changed since the base that no unit test runs (docs/dev/08 §8.4); run after `bun run test:coverage`, locally and in CI.

import { existsSync, readFileSync } from 'node:fs';
import {
	addedLines,
	parseLcov,
	untestedProblems,
	type ChangedFile
} from '../src/lib/changed-coverage';

const base = process.argv[2] ?? 'origin/main';
const REPORT = 'coverage/lcov.info';

function git(...args: string[]): string {
	const run = Bun.spawnSync(['git', '-c', 'core.quotepath=false', ...args]);
	if (run.exitCode !== 0) throw new Error(`changed-coverage: ${run.stderr.toString().trim()}`);
	return run.stdout.toString();
}

if (!existsSync(REPORT)) {
	throw new Error(`changed-coverage: no ${REPORT}; run \`bun run test:coverage\` first`);
}
const coverage = parseLcov(readFileSync(REPORT, 'utf8'));

const from = git('merge-base', base, 'HEAD').trim();
// The parser needs these prefixes whatever the developer's git config says.
const PREFIXES = ['--src-prefix=a/', '--dst-prefix=b/'];
const changed = addedLines(
	git('diff', '-U0', '-M', ...PREFIXES, from, '--', 'src', 'eslint-rules')
);
const untracked = git('ls-files', '-z', '--others', '--exclude-standard', 'src', 'eslint-rules');

const files: ChangedFile[] = [
	...[...changed].map(([path, lines]) => ({ path, text: readFileSync(path, 'utf8'), lines })),
	...untracked
		.split('\0')
		.filter(Boolean)
		.map((path) => {
			const text = readFileSync(path, 'utf8');
			return { path, text, lines: text.split('\n').map((_, i) => i + 1) };
		})
];

const problems = untestedProblems(files, coverage);
for (const problem of problems) console.error(`changed-coverage: ${problem}`);
if (problems.length > 0) process.exit(1);
console.log('changed-coverage: ok');
