// Runs `bun test --coverage` and scripts/changed-coverage.ts in a throwaway repo, so a breach really fails it.
import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const SCRIPT = join(import.meta.dir, '../../scripts/changed-coverage.ts');
const root = mkdtempSync(join(tmpdir(), 'changed-coverage-'));

afterAll(() => rmSync(root, { recursive: true, force: true }));

const BASE = 'export function sign(n: number) {\n\treturn n;\n}\n';
const BRANCHED =
	'export function sign(n: number) {\n\tif (n < 0) {\n\t\treturn -1;\n\t}\n\treturn n;\n}\n';
const testFor = (argument: number) =>
	`import { expect, it } from 'bun:test';\nimport { sign } from './sign';\nit('signs', () => expect(sign(${argument})).toBeDefined());\n`;

/** A repo with `sign` on origin/main and the given files changed on top, then covered. */
function covered(files: Record<string, string>) {
	const repo = mkdtempSync(join(root, 'repo-'));
	const env = { PATH: process.env.PATH, GIT_CONFIG_GLOBAL: '/dev/null' };
	const run = (command: string[]) => Bun.spawnSync(command, { cwd: repo, env });
	const git = (...args: string[]) => {
		const identity = ['-c', 'user.name=t', '-c', 'user.email=t@example.org'];
		const done = run(['git', ...identity, '-c', 'commit.gpgsign=false', ...args]);
		if (done.exitCode !== 0) throw new Error(done.stderr.toString());
	};
	const write = (entries: Record<string, string>) => {
		for (const [file, content] of Object.entries(entries)) {
			mkdirSync(join(repo, dirname(file)), { recursive: true });
			writeFileSync(join(repo, file), content);
		}
	};
	git('init', '-q');
	write({ 'src/sign.ts': BASE, 'src/sign.test.ts': testFor(1) });
	git('add', '-A');
	git('commit', '-q', '-m', 'chore: base');
	git('update-ref', 'refs/remotes/origin/main', 'HEAD');
	write(files);
	const tests = run([
		process.execPath,
		'test',
		'src',
		'--coverage',
		'--coverage-reporter=lcov',
		'--coverage-dir=coverage'
	]);
	if (tests.exitCode !== 0) throw new Error(tests.stderr.toString());
	const check = run([process.execPath, SCRIPT]);
	return { code: check.exitCode, stderr: check.stderr.toString() };
}

describe('changed-coverage.ts', () => {
	it('fails a new branch no test takes', () => {
		const result = covered({ 'src/sign.ts': BRANCHED });

		expect(result.code).toBe(1);
		expect(result.stderr).toContain('src/sign.ts: no unit test runs changed line 3;');
	});

	it('passes once a test takes it', () => {
		const result = covered({ 'src/sign.ts': BRANCHED, 'src/sign.test.ts': testFor(-1) });

		expect(result).toEqual({ code: 0, stderr: '' });
	});

	it('fails a new file git does not track yet', () => {
		const result = covered({ 'src/extra.ts': 'export const extra = () => 1;\n' });

		expect(result.code).toBe(1);
		expect(result.stderr).toContain('src/extra.ts: no unit test runs changed line 1;');
	});
});
