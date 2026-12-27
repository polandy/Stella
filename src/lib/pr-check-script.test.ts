// Runs scripts/pr-check.ts in a throwaway repo with a stand-in `gh`, so a breach really fails it.
import { afterAll, describe, expect, it } from 'bun:test';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const SCRIPT = join(import.meta.dir, '../../scripts/pr-check.ts');
const root = mkdtempSync(join(tmpdir(), 'pr-check-'));

afterAll(() => rmSync(root, { recursive: true, force: true }));

const HEADER = "# What's new\nlanguages: en, de\nsince: 0.1.0\n";
const WHATSNEW_FILES = {
	'whatsnew.md': HEADER,
	'CHANGELOG.md': '# Changelog\n',
	'.release-please-manifest.json': '{ ".": "0.1.0" }\n'
};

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
	for (const [file, content] of Object.entries(WHATSNEW_FILES)) {
		writeFileSync(join(repo, file), content);
	}
	git('add', '-A');
	git('commit', '-q', '-m', 'chore: base');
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

	const prOf = (baseRefName: string, headRefOid: string) => ({
		title: 'fix(when): a day',
		body: 'Reads the day.',
		files: [],
		commits: [],
		comments: [],
		baseRefName,
		headRefOid
	});

	it("judges the PR's head, not what is checked out", () => {
		const { repo, head, git } = branch([[TEST, SOURCE]]);
		git('checkout', '-q', 'refs/remotes/origin/main');

		const result = prCheck(repo, prOf('main', head));

		expect(result.code).toBe(1);
		expect(result.stderr).toContain('pr-check: Test-first order:');
	});

	it("judges only the commits ahead of the PR's own base", () => {
		const { repo, head, git } = branch([[TEST], [TEST, SOURCE]]);
		// Stacked on the test commit: from main the order holds, from this base it does not.
		git('update-ref', 'refs/remotes/origin/stack', 'HEAD~1');

		const result = prCheck(repo, prOf('stack', head));

		expect(result.code).toBe(1);
		expect(result.stderr).toContain('pr-check: Test-first order:');
	});

	it('fails loud on a head it cannot read', () => {
		const { repo } = branch([[TEST]]);
		const unknown = '0'.repeat(40);

		const result = prCheck(repo, prOf('main', unknown));

		expect(result.code).toBe(1);
		expect(result.stderr).toContain(
			`error: pr-check: cannot read the commits of origin/main..${unknown}; fetch them\n`
		);
	});
});

describe('pr-check.sh on a body that names a missing file', () => {
	const prWith = (body: string, head: string) => ({
		title: 'fix(when): a day',
		body,
		files: [],
		commits: [],
		comments: [],
		baseRefName: 'main',
		headRefOid: head
	});

	it('fails when the file is not in the PR head', () => {
		const { repo, head } = branch([[TEST], [SOURCE]]);

		const result = prCheck(repo, prWith('Fixes `src/gone.ts`.', head));

		expect(result.code).toBe(1);
		expect(result.stderr).toContain('pr-check: The PR body names `src/gone.ts`');
	});

	it('passes when the file is in the PR head', () => {
		const { repo, head } = branch([[TEST], [SOURCE]]);

		expect(prCheck(repo, prWith(`Fixes \`${SOURCE}\`.`, head))).toEqual({ code: 0, stderr: '' });
	});

	it('reads the tree of the PR head, not the checked-out one', () => {
		const { repo, head, git } = branch([[TEST], [SOURCE]]);
		git('checkout', '-q', 'refs/remotes/origin/main');

		expect(prCheck(repo, prWith(`Fixes \`${SOURCE}\`.`, head))).toEqual({ code: 0, stderr: '' });
	});

	it('rejects a file that exists only at the checked-out commit', () => {
		const { repo, git } = branch([[TEST], [SOURCE]]);
		const head = git('rev-parse', 'HEAD~1');

		const result = prCheck(repo, prWith(`Fixes \`${SOURCE}\`.`, head));

		expect(result.code).toBe(1);
		expect(result.stderr).toContain(`pr-check: The PR body names \`${SOURCE}\``);
	});

	it('fails loud when it cannot diff against the base', () => {
		const { repo, head, git } = branch([[TEST], [SOURCE]]);
		// A base with no common ancestor: the log reads, the three-dot diff cannot.
		git('checkout', '-q', '--orphan', 'other');
		git('rm', '-rq', '--cached', '.');
		git('commit', '-q', '--allow-empty', '-m', 'chore: unrelated');
		git('update-ref', 'refs/remotes/origin/stack', 'HEAD');

		const result = prCheck(repo, { ...prWith('Reads the day.', head), baseRefName: 'stack' });

		expect(result.code).toBe(1);
		expect(result.stderr).toContain(
			`error: pr-check: cannot diff origin/stack...${head}; fetch it\n`
		);
	});

	it('accepts both the old and the new path of a rename', () => {
		const { repo, git } = branch([[SOURCE]]);
		git('update-ref', 'refs/remotes/origin/main', 'HEAD');
		git('mv', SOURCE, 'src/moved.ts');
		git('commit', '-q', '-m', 'fix(when): move');
		const head = git('rev-parse', 'HEAD');

		const result = prCheck(repo, {
			...prWith(`Moves \`${SOURCE}\` to \`src/moved.ts\`.`, head),
			files: [{ path: 'src/moved.ts' }]
		});

		expect(result).toEqual({ code: 0, stderr: '' });
	});
});

describe('pr-check.sh on a UI change without a screenshot', () => {
	const UI = 'src/lib/components/ui/Button.svelte';
	const prWith = (comments: string[], head: string) => ({
		title: 'fix(ui): a button',
		body: 'Restyles it.\n\n## How to test by hand\n\nOpen it.',
		files: [{ path: UI }],
		commits: [],
		comments: comments.map((body) => ({ body })),
		baseRefName: 'main',
		headRefOid: head
	});

	it('fails when no image is linked', () => {
		const { repo, head } = branch([[UI]]);

		const result = prCheck(repo, prWith(['![shot](TODO)'], head));

		expect(result.code).toBe(1);
		expect(result.stderr).toContain('pr-check: UI paths changed: add a screenshot');
	});

	it('passes with a linked image', () => {
		const { repo, head } = branch([[UI]]);

		expect(prCheck(repo, prWith(['![shot](https://example.org/a.png)'], head))).toEqual({
			code: 0,
			stderr: ''
		});
	});
});

describe('pr-check.sh on the release text', () => {
	it('fails a tree the whatsnew check rejects', () => {
		const { repo } = branch([[TEST], [SOURCE]]);
		writeFileSync(join(repo, 'whatsnew.md'), `${HEADER}\n## 0.0.9\nnothing visible: x\n`);

		const result = prCheck(repo);

		expect(result.code).toBe(1);
		expect(result.stderr).toContain(
			'pr-check: whatsnew.md: 0.0.9 is not a version of CHANGELOG.md'
		);
	});

	it('compares with the base of the branch', () => {
		const { repo } = branch([[TEST], [SOURCE]]);
		writeFileSync(join(repo, 'whatsnew.md'), HEADER.replace('0.1.0', '9.0.0'));

		const result = prCheck(repo);

		expect(result.code).toBe(1);
		expect(result.stderr).toContain('pr-check: whatsnew.md: the header');
	});
});

describe('pr-check.sh on a decision without its spec change', () => {
	const SPEC = 'docs/dev/spec.md';
	/** A branch that adds a two-section spec, then rewrites a line of section 1.1 only. */
	function specBranch() {
		const { repo, git } = branch([]);
		const write = (first: string) => {
			mkdirSync(join(repo, 'docs/dev'), { recursive: true });
			writeFileSync(join(repo, SPEC), `## 1.1 A\n\n${first}\n\n## 1.2 B\n\nb\n`);
			git('add', '-A');
			git('commit', '-q', '-m', `docs: ${first}`);
		};
		write('old');
		git('update-ref', 'refs/remotes/origin/main', 'HEAD');
		write('new');
		return { repo, git, head: git('rev-parse', 'HEAD') };
	}
	const prWith = (decision: string, head: string) => ({
		title: 'docs(spec): a rule',
		body: `Says it.\n\n## Decisions (self)\n\n- ${decision}\n`,
		files: [{ path: SPEC }],
		commits: [],
		comments: [],
		baseRefName: 'main',
		headRefOid: head
	});

	it('fails a link to a section the PR leaves alone', () => {
		const { repo, head } = specBranch();

		const result = prCheck(repo, prWith(`Keep b: §1.2 of ${SPEC}`, head));

		expect(result.code).toBe(1);
		expect(result.stderr).toContain(`pr-check: Decision "Keep b: §1.2 of ${SPEC}" links no spec`);
	});

	it("passes a link to the section changed at the PR's head", () => {
		const { repo, head, git } = specBranch();
		git('checkout', '-q', 'refs/remotes/origin/main');

		expect(prCheck(repo, prWith(`New a: §1.1 of ${SPEC}`, head))).toEqual({ code: 0, stderr: '' });
	});
});
