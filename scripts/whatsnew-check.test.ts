// Rules R1 to R5 and the PR rule (docs/dev/09 §9.3); run through src/lib/whatsnew/check.test.ts.
import { afterAll, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkWhatsNew, releaseTextProblem, type Tree } from './whatsnew-check';

const SCRIPT = join(import.meta.dir, 'whatsnew-check.ts');
const HEADER = "# What's new\nlanguages: en, de\nsince: 0.1.36\n";
const POINT = '- **A.** One sentence. `everywhere`';
const section = (version: string, text = 'A.') =>
	`\n## ${version}\n### en\n${POINT.replace('A.', text)}\n### de\n${POINT}\n`;
const changelog = (...releases: [string, 'Features' | 'Bug Fixes'][]) =>
	'# Changelog\n' +
	releases
		.map(([v, kind]) => `\n## [${v}](https://x.test) (2050-01-01)\n\n\n### ${kind}\n\n* a\n`)
		.join('');

const released = changelog(['0.1.36', 'Features'], ['0.1.35', 'Features']);
const tree = (over: Partial<Tree> = {}): Tree => ({
	text: HEADER + section('0.1.36'),
	version: '0.1.36',
	changelog: released,
	...over
});

describe('checkWhatsNew', () => {
	it('passes a released version with its text and a pending one', () => {
		const text = HEADER + section('0.1.37') + section('0.1.36');
		expect(checkWhatsNew(tree({ text }))).toEqual([]);
	});

	it('passes a release with only fixes and no section', () => {
		const fixes = changelog(['0.1.37', 'Bug Fixes'], ['0.1.36', 'Features']);
		expect(checkWhatsNew(tree({ version: '0.1.37', changelog: fixes }))).toEqual([]);
	});

	it('R1: fails a broken file, naming the skill', () => {
		expect(checkWhatsNew(tree({ text: HEADER + '\n## 0.1.36\n' }))).toEqual([
			'whatsnew.md: 0.1.36: neither points nor "nothing visible: <reason>" (skill `whatsnew`, docs/dev/09)'
		]);
	});

	it('R1: fails a missing file', () => {
		expect(checkWhatsNew(tree({ text: null }))).toEqual([
			'whatsnew.md is missing (skill `whatsnew`, docs/dev/09)'
		]);
	});

	it.each(['en', 'de, en', 'en, fr'])('R1: fails the languages "%s"', (languages) => {
		const text = HEADER.replace('en, de', languages);
		expect(checkWhatsNew(tree({ text, version: '0.1.35' }))).toEqual([
			`whatsnew.md: "languages: ${languages}" must be the app's, default first: en, de (skill \`whatsnew\`, docs/dev/09)`
		]);
	});

	it('R1: keeps at most 20 sections', () => {
		const versions = Array.from({ length: 21 }, (_, i) => `0.1.${56 - i}`);
		const text = HEADER + versions.map((v) => section(v)).join('');
		const all = changelog(...versions.map((v): [string, 'Features'] => [v, 'Features']));
		expect(checkWhatsNew(tree({ text, version: '0.1.56', changelog: all }))).toEqual([
			'whatsnew.md: 21 sections, at most 20: delete from the bottom (skill `whatsnew`, docs/dev/09)'
		]);
	});

	it.each([
		['ascending', ['0.1.35', '0.1.36']],
		['twice', ['0.1.36', '0.1.36']]
	])('R2: fails sections %s', (_, [first = '', second = '']) => {
		const text = HEADER + section(first) + section(second);
		expect(checkWhatsNew(tree({ text }))).toEqual([
			`whatsnew.md: ${second} stands below ${first}: newest first, each once (skill \`whatsnew\`, docs/dev/09)`
		]);
	});

	it('R2: fails a second section above the released version', () => {
		const text = HEADER + section('0.1.38') + section('0.1.37') + section('0.1.36');
		expect(checkWhatsNew(tree({ text }))).toEqual([
			'whatsnew.md: 0.1.38, 0.1.37 are above the released 0.1.36, only one may be pending (skill `whatsnew`, docs/dev/09)'
		]);
	});

	it('R3: fails a section for a version the changelog does not have', () => {
		const text = HEADER + section('0.1.36') + section('0.1.34');
		expect(checkWhatsNew(tree({ text }))).toEqual([
			'whatsnew.md: 0.1.34 is not a version of CHANGELOG.md (skill `whatsnew`, docs/dev/09)'
		]);
	});

	const missing =
		'whatsnew.md: release 0.1.36 has Features but no section: run `/whatsnew release` (skill `whatsnew`, docs/dev/09)';

	it('R4: fails a release with Features and no section', () => {
		expect(checkWhatsNew(tree({ text: HEADER }))).toEqual([missing]);
	});

	it('R4: asks nothing for a release before `since`', () => {
		expect(checkWhatsNew(tree({ text: HEADER, version: '0.1.35' }))).toEqual([]);
	});

	it('R3 and R4: fail a pending heading that was not the version released', () => {
		const text = HEADER + section('0.1.36');
		const minor = changelog(['0.2.0', 'Features']);
		expect(checkWhatsNew(tree({ text, version: '0.2.0', changelog: minor }))).toEqual([
			'whatsnew.md: 0.1.36 is not a version of CHANGELOG.md (skill `whatsnew`, docs/dev/09)',
			missing.replace('0.1.36', '0.2.0')
		]);
	});

	describe('R5', () => {
		const base = tree({ text: HEADER + section('0.1.36') + section('0.1.35') });
		const frozen = (version: string, what: string) =>
			`whatsnew.md: ${version} is released and ${what} (skill \`whatsnew\`, docs/dev/09)`;
		const check = (text: string) => checkWhatsNew({ ...base, text }, base);

		it('passes an untouched file, a new pending section and the oldest deleted', () => {
			expect(check(base.text ?? '')).toEqual([]);
			expect(check(HEADER + section('0.1.37') + section('0.1.36') + section('0.1.35'))).toEqual([]);
			expect(check(HEADER + section('0.1.36'))).toEqual([]);
		});

		it('fails a changed released section', () => {
			expect(check(HEADER + section('0.1.36', 'Other.') + section('0.1.35'))).toEqual([
				frozen('0.1.36', 'may not change: a correction is a new point')
			]);
		});

		it('fails a released section removed from above an older one', () => {
			const newer = checkWhatsNew({ ...base, text: HEADER + section('0.1.35') }, base);
			expect(newer).toContain(frozen('0.1.36', 'only the oldest may be deleted'));
		});

		it('fails a text written late for a released version', () => {
			const old = tree({ text: HEADER + section('0.1.36') });
			expect(checkWhatsNew(base, old)).toEqual([frozen('0.1.35', 'gets no new text')]);
		});

		it('lets the missing text of the latest release be added', () => {
			expect(checkWhatsNew(base, tree({ text: HEADER + section('0.1.35') }))).toEqual([]);
		});

		it('fails a changed header', () => {
			const text = (base.text ?? '').replace('since: 0.1.36', 'since: 0.2.0');
			expect(check(text)).toEqual([
				'whatsnew.md: the header (`languages:`, `since:`) may not change (skill `whatsnew`, docs/dev/09)'
			]);
		});

		it('judges nothing against a base without the file', () => {
			expect(checkWhatsNew(base, { ...base, text: null })).toEqual([]);
		});
	});
});

describe('releaseTextProblem', () => {
	const WANTED =
		'A `feat` PR changes whatsnew.md or says `Whats-New: none (<reason>)` on a line of its body (skill `whatsnew`, docs/dev/09)';
	const feat = { title: 'feat: a day', body: 'Adds a day.', files: ['src/day.ts'] };

	it('asks every feat title for it', () => {
		for (const title of ['feat: a day', 'feat(when)!: a day']) {
			expect(releaseTextProblem({ ...feat, title })).toBe(WANTED);
		}
	});

	it('is content with a changed whatsnew.md or a stated reason', () => {
		expect(releaseTextProblem({ ...feat, files: ['whatsnew.md'] })).toBeNull();
		const body = 'Adds a day.\n\nWhats-New: none (internal only)\n';
		expect(releaseTextProblem({ ...feat, body })).toBeNull();
	});

	it.each([
		['no reason', 'Whats-New: none'],
		['an empty reason', 'Whats-New: none ()'],
		['a blank reason', 'Whats-New: none (  )'],
		['the line in the middle of a sentence', 'We say Whats-New: none (x) here.'],
		['the line in a code fence', '```\nWhats-New: none (x)\n```']
	])('refuses %s', (_, body) => {
		expect(releaseTextProblem({ ...feat, body })).toBe(WANTED);
	});

	it('asks nothing of a fix, or of a branch without a PR', () => {
		expect(releaseTextProblem({ ...feat, title: 'fix: a day' })).toBeNull();
		expect(releaseTextProblem({ ...feat, body: null })).toBeNull();
	});
});

describe('scripts/whatsnew-check.ts', () => {
	const root = mkdtempSync(join(tmpdir(), 'whatsnew-'));
	afterAll(() => rmSync(root, { recursive: true, force: true }));

	function run(cwd: string, ...args: string[]) {
		const proc = Bun.spawnSync([process.execPath, SCRIPT, ...args], { cwd });
		return { code: proc.exitCode, out: proc.stdout.toString() + proc.stderr.toString() };
	}

	function repo(text: string) {
		const dir = mkdtempSync(join(root, 'repo-'));
		const git = (...args: string[]) => {
			const identity = ['-c', 'user.name=t', '-c', 'user.email=t@example.org'];
			const proc = Bun.spawnSync(['git', ...identity, '-c', 'commit.gpgsign=false', ...args], {
				cwd: dir,
				env: {
					PATH: process.env.PATH,
					GIT_CONFIG_GLOBAL: '/dev/null',
					GIT_CONFIG_SYSTEM: '/dev/null'
				}
			});
			if (proc.exitCode !== 0) throw new Error(proc.stderr.toString());
		};
		writeFileSync(join(dir, 'whatsnew.md'), text);
		writeFileSync(join(dir, 'CHANGELOG.md'), released);
		writeFileSync(join(dir, '.release-please-manifest.json'), '{ ".": "0.1.36" }\n');
		git('init', '-q');
		git('add', '-A');
		git('commit', '-q', '-m', 'chore: base');
		return dir;
	}

	it('exits 0 on a good tree and 1 with the breach on a bad one', () => {
		expect(run(repo(HEADER + section('0.1.36')))).toEqual({ code: 0, out: 'whatsnew-check: ok\n' });
		const bad = run(repo(HEADER));
		expect(bad.code).toBe(1);
		expect(bad.out).toContain('release 0.1.36 has Features but no section');
	});

	it('compares with --base', () => {
		const dir = repo(HEADER + section('0.1.36'));
		writeFileSync(join(dir, 'whatsnew.md'), HEADER + section('0.1.36', 'Other.'));
		expect(run(dir).code).toBe(0);
		const based = run(dir, '--base', 'HEAD');
		expect(based.code).toBe(1);
		expect(based.out).toContain('0.1.36 is released and may not change');
	});

	it('fails on a base it cannot read', () => {
		const result = run(repo(HEADER + section('0.1.36')), '--base', 'origin/nope');
		expect(result.code).not.toBe(0);
		expect(result.out).toContain('cannot read origin/nope');
	});

	it('is run by pr-check.ts, which also asks a feat PR for its release text', () => {
		const dir = repo(HEADER + section('0.1.36'));
		const git = (...args: string[]) =>
			Bun.spawnSync(['git', ...args], { cwd: dir })
				.stdout.toString()
				.trim();
		git('update-ref', 'refs/remotes/origin/main', 'HEAD');
		const pr = JSON.stringify({
			title: 'feat: a day',
			body: 'Adds a day.',
			files: [],
			commits: [],
			comments: [],
			baseRefName: 'main',
			headRefOid: git('rev-parse', 'HEAD')
		});
		const bin = mkdtempSync(join(root, 'bin-'));
		writeFileSync(join(bin, 'gh'), `#!/bin/sh\ncat <<'PR'\n${pr}\nPR\n`, { mode: 0o755 });
		writeFileSync(join(dir, 'whatsnew.md'), HEADER + section('0.1.36', 'Other.'));

		const proc = Bun.spawnSync([process.execPath, join(import.meta.dir, 'pr-check.ts')], {
			cwd: dir,
			env: { PATH: `${bin}:${process.env.PATH}` }
		});

		expect(proc.exitCode).toBe(1);
		const out = proc.stderr.toString();
		expect(out).toContain('pr-check: A `feat` PR changes whatsnew.md');
		expect(out).toContain('pr-check: whatsnew.md: 0.1.36 is released and may not change');
	});

	it("passes the repository's own files", () => {
		expect(run(join(import.meta.dir, '..')).out).toBe('whatsnew-check: ok\n');
	});
});
