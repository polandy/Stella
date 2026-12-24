// Runs scripts/pr-check.ts in a throwaway repo with a stand-in `gh`, so a breach really fails it.
import { afterAll, describe, expect, it } from 'bun:test';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const SCRIPT = join(import.meta.dir, '../../scripts/pr-check.ts');
const root = mkdtempSync(join(tmpdir(), 'pr-check-'));

afterAll(() => rmSync(root, { recursive: true, force: true }));

/** A repo whose branch holds one commit per entry, each writing the given files. */
function branch(commits: readonly (readonly string[])[]) {
	const repo = mkdtempSync(join(root, 'repo-'));
	const git = (...args: string[]) => {
		const identity = ['-c', 'user.name=t', '-c', 'user.email=t@example.org'];
		const run = Bun.spawnSync(['git', ...identity, '-c', 'commit.gpgsign=false', ...args], {
			cwd: repo,
			env: {
				PATH: process.env.PATH,
				GIT_CONFIG_GLOBAL: '/dev/null',
				GIT_CONFIG_SYSTEM: '/dev/null'
			}
		});
		if (run.exitCode !== 0) throw new Error(run.stderr.toString());
		return run.stdout.toString().trim();
	};
	git('init', '-q');
	git('commit', '-q', '--allow-empty', '-m', 'chore: base');
	git('update-ref', 'refs/remotes/origin/main', 'HEAD');
	commits.forEach((files, index) => {
		for (const file of files) {
			mkdirSync(join(repo, dirname(file)), { recursive: true });
			writeFileSync(join(repo, file), `// ${index}\n`);
		}
		git('add', '-A');
		git('commit', '-q', '-m', `fix(when): step ${index + 1}`);
	});
	return { repo, head: git('rev-parse', 'HEAD'), git };
}

/** Runs the script with a `gh` that answers `pr`, or fails like a branch without a PR. */
function prCheck(repo: string, pr?: object) {
	const bin = mkdtempSync(join(root, 'bin-'));
	const answer = join(bin, 'pr.json');
	if (pr) writeFileSync(answer, JSON.stringify(pr));
	writeFileSync(join(bin, 'gh'), `#!/bin/sh\n${pr ? `cat '${answer}'` : 'exit 1'}\n`);
	chmodSync(join(bin, 'gh'), 0o755);
	const run = Bun.spawnSync([process.execPath, SCRIPT], {
		cwd: repo,
		env: { PATH: `${bin}:${process.env.PATH}` }
	});
	return { code: run.exitCode, stderr: run.stderr.toString() };
}

const SOURCE = 'src/day.ts';
const TEST = 'src/day.test.ts';

describe('pr-check.sh on a test-first breach', () => {
	it('fails a branch without a PR', () => {
		const { repo } = branch([[TEST, SOURCE]]);

		const result = prCheck(repo);

		expect(result.code).toBe(1);
		expect(result.stderr).toContain('pr-check: Test-first order:');
	});

	it('passes a branch with the test committed first', () => {
		const { repo } = branch([[TEST], [SOURCE]]);

		expect(prCheck(repo)).toEqual({ code: 0, stderr: '' });
	});

	it("judges the PR's head and base, not what is checked out", () => {
		const { repo, head, git } = branch([[TEST, SOURCE]]);
		git('checkout', '-q', 'refs/remotes/origin/main');

		const result = prCheck(repo, {
			title: 'fix(when): a day',
			body: 'Reads the day.',
			files: [],
			commits: [],
			comments: [],
			baseRefName: 'main',
			headRefOid: head
		});

		expect(result.code).toBe(1);
		expect(result.stderr).toContain('pr-check: Test-first order:');
	});
});
