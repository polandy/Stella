// Runs scripts/quick-check.ts in a throwaway repo with real git and bun and stand-ins for the other tools.
import { afterAll, describe, expect, it } from 'bun:test';
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	renameSync,
	rmSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const SCRIPT = join(import.meta.dir, '../../scripts/quick-check.ts');
const root = realpathSync(mkdtempSync(join(tmpdir(), 'quick-check-')));

afterAll(() => rmSync(root, { recursive: true, force: true }));

const SIGN = 'export const sign = (n: number) => n;\n';
const testOf = (name: string, expected: number) =>
	`import { expect, it } from 'bun:test';\nimport { ${name} } from './${name}';\nit('keeps ${name}', () => {\n\texpect(${name}(1)).toBe(${expected});\n});\n`;
const GUARD = `import { readFileSync } from 'node:fs';\nimport { expect, it } from 'bun:test';\nimport { sign } from './sign';\nit('guards', () => {\n\tsign(1);\n\texpect(readFileSync('Logo.svelte', 'utf8')).not.toContain('forbidden');\n});\n`;

const TOOLS = {
	prettier: 'echo "All matched files use Prettier code style!"',
	eslint: `echo '[{"filePath":"x","messages":[]}]'`,
	'svelte-kit': 'exit 0',
	'svelte-check': 'echo "1 COMPLETED 1 FILES 0 ERRORS"'
};

function repository() {
	const repo = mkdtempSync(join(root, 'repo-'));
	const env = {
		PATH: process.env.PATH,
		GIT_CONFIG_GLOBAL: '/dev/null',
		GIT_AUTHOR_NAME: 't',
		GIT_AUTHOR_EMAIL: 't@example.org',
		GIT_COMMITTER_NAME: 't',
		GIT_COMMITTER_EMAIL: 't@example.org'
	};
	const git = (...args: string[]) => {
		const done = Bun.spawnSync(['git', ...args], { cwd: repo, env });
		if (done.exitCode !== 0) throw new Error(done.stderr.toString());
		return done.stdout.toString().trim();
	};
	const write = (entries: Record<string, string>) => {
		for (const [file, content] of Object.entries(entries)) {
			mkdirSync(join(repo, dirname(file)), { recursive: true });
			writeFileSync(join(repo, file), content);
		}
	};
	/** Replaces a tool; the script sees its arguments in `$@`. */
	const tool = (name: string, body: string) => {
		const file = `node_modules/.bin/${name}`;
		write({ [file]: `#!/bin/sh\nprintf '%s\\n' "$@" > .git/args-${name}\n${body}\n` });
		chmodSync(join(repo, file), 0o755);
	};
	const commit = (message: string) => {
		git('add', '-A');
		git('commit', '-q', '-m', message);
		return git('rev-parse', 'HEAD');
	};
	const check = (extra: Record<string, string> = {}) => {
		const done = Bun.spawnSync([process.execPath, SCRIPT], {
			cwd: repo,
			env: { ...env, ...extra }
		});
		return { code: done.exitCode, text: done.stdout.toString() + done.stderr.toString() };
	};
	const args = (name: string) => readFileSync(join(repo, `.git/args-${name}`), 'utf8').split('\n');
	const path = (file: string) => join(repo, file);

	git('init', '-q');
	for (const [name, body] of Object.entries(TOOLS)) tool(name, body);
	write({
		'.gitignore': 'node_modules\ncoverage\n',
		'.prettierignore': '*.md\n',
		'scripts/types-ratchet.ts': '',
		'package.json': '{"version":"1","scripts":{"a":"b"}}',
		'Logo.svelte': '<p>logo</p>\n',
		'src/sign.ts': SIGN,
		'src/sign.test.ts': testOf('sign', 1),
		'src/guard.test.ts': GUARD
	});
	commit('chore: base');
	git('update-ref', 'refs/remotes/origin/main', 'HEAD');
	return { git, write, tool, commit, check, args, path };
}

const NEXT = { 'src/sign.ts': 'export const sign = (n: number) => n + 0;\n' };

describe('quick-check.ts', () => {
	it('is green in one line for a sound change, and says what it left out', () => {
		const repo = repository();
		repo.write(NEXT);

		const { code, text } = repo.check();

		expect(text).toMatch(
			/^quick check GREEN: 1 changed file, .*affected\(2\) guards\(2\) coverage/
		);
		expect(text).toContain('NOT checked: the whole unit suite, e2e');
		expect(text.trim().split('\n')).toHaveLength(1);
		expect(code).toBe(0);
	});

	it('says nothing was checked when nothing changed', () => {
		const { code, text } = repository().check();

		expect(text).toContain('nothing changed, nothing checked');
		expect(text).not.toContain('GREEN');
		expect(code).toBe(0);
	});

	it('is red with place and command for a test the change breaks, committed on a detached head', () => {
		const repo = repository();
		repo.write({ 'src/sign.ts': 'export const sign = (n: number) => n + 1;\n' });
		repo.commit('feat: more');
		repo.git('checkout', '-q', '--detach');

		const { code, text } = repo.check();

		expect(text).toContain('src/sign.test.ts:4');
		expect(text).toContain("alone: bun test './src/sign.test.ts'");
		expect(code).toBe(1);
	});

	it('is green for a component alone, which no test imports', () => {
		const repo = repository();
		repo.write({ 'src/Card.svelte': '<p>card</p>\n' });

		const { code, text } = repo.check();

		expect(text).toContain('affected(0)');
		expect(code).toBe(0);
	});

	it('refuses a focused test, which would hide the failing one beside it', () => {
		const repo = repository();
		repo.write({
			'src/sign.ts': 'export const sign = (n: number) => n + 1;\n',
			'src/sign.test.ts': `${testOf('sign', 1)}it.only('y', () => {});\n`
		});

		const { code, text } = repo.check();

		expect(text).toContain('src/sign.test.ts:6  .only is disabled');
		expect(code).toBe(1);
	});

	it('names the CI jobs the changed files belong to as not checked', () => {
		const repo = repository();
		repo.write({ ...NEXT, '.github/workflows/ci.yml': 'on: push\n', Dockerfile: 'FROM x\n' });

		const { code, text } = repo.check();

		expect(text).toMatch(/GREEN.* NOT checked: .*pr-check, workflow lint, image\.$/m);
		expect(code).toBe(0);
	});

	it('asks for a test for a new file no test loads', () => {
		const repo = repository();
		repo.write({ 'src/extra.ts': 'export const extra = () => 1;\n' });

		const { code, text } = repo.check();

		expect(text).toContain('src/extra.ts:1  no unit test runs changed line 1');
		expect(code).toBe(1);
	});

	it('runs a test that only reads the changed file', () => {
		const repo = repository();
		repo.write({ 'Logo.svelte': '<p>forbidden</p>\n' });

		const { code, text } = repo.check();

		expect(text).toContain('src/guard.test.ts:6');
		expect(code).toBe(1);
	});

	it('runs the whole suite for a deleted file, which --changed does not see', () => {
		const repo = repository();
		rmSync(repo.path('src/sign.ts'));

		const { code, text } = repo.check();

		expect(text).toContain("src/sign.test.ts  Cannot find module './sign'");
		expect(text).toContain('NOT checked: coverage, e2e');
		expect(text).not.toContain('the tool failed');
		expect(code).toBe(1);
	});

	it('hands paths with spaces and brackets to the tools, and no ignored or deleted one', () => {
		const repo = repository();
		repo.write({ 'src/(app)/[id]/a b.svelte': '<p>a</p>\n', 'notes.md': '# a\n' });
		rmSync(repo.path('Logo.svelte'));
		repo.write({
			'src/guard.test.ts': "import { it } from 'bun:test';\nimport './sign';\nit('x', () => {});\n"
		});

		repo.check();

		expect(repo.args('prettier')).toContain('src/(app)/[id]/a b.svelte');
		expect(repo.args('prettier')).not.toContain('Logo.svelte');
		expect(repo.args('prettier')).not.toContain('notes.md');
		expect(repo.args('eslint')).toContain('src/(app)/[id]/a b.svelte');
	});

	it.each([
		['fails with no finding', 'echo broken >&2; exit 2', 'exit 2'],
		['exits 0 without a result', 'exit 0', 'no result'],
		['is killed', 'kill -9 $$', 'SIGKILL']
	])('is not finished when a tool %s', (_, body, why) => {
		const repo = repository();
		repo.write(NEXT);
		repo.tool('eslint', body);

		const { code, text } = repo.check();

		expect(text).toStartWith('quick check NOT FINISHED, this is not green: lint');
		expect(text).toContain(why);
		expect(code).toBe(2);
	});

	it('is not finished when a tool is not installed, instead of fetching one', () => {
		const repo = repository();
		repo.write(NEXT);
		rmSync(repo.path('node_modules/.bin/eslint'));

		const { code, text } = repo.check();

		expect(text).toContain('NOT FINISHED, this is not green: lint');
		expect(text).toContain('bun install --frozen-lockfile');
		expect(code).toBe(2);
	});

	// The grandchild holds the output pipe: only killing the whole group lets the check end.
	it('kills a hanging tool with its children at the time limit', () => {
		const repo = repository();
		repo.write(NEXT);
		repo.tool('eslint', 'tail -f /dev/null & wait');

		const { code, text } = repo.check({ QUICK_CHECK_TIMEOUT_MS: '1500' });

		expect(text).toContain('NOT FINISHED');
		expect(text).toContain('lint  timed out');
		expect(code).toBe(2);
	});

	it('starts no further tool after the time limit', () => {
		const repo = repository();
		repo.write(NEXT);
		repo.tool('svelte-kit', 'trap "" TERM; tail -f /dev/null');
		repo.tool('svelte-check', 'tail -f /dev/null');

		const { code, text } = repo.check({ QUICK_CHECK_TIMEOUT_MS: '1500' });

		expect(text).toContain('types  timed out');
		expect(code).toBe(2);
		expect(existsSync(repo.path('.git/args-svelte-check'))).toBe(false);
	});

	it('reads an untracked link as a link, wherever it leads', () => {
		const repo = repository();
		repo.write(NEXT);
		symlinkSync('src', repo.path('folder-link'));
		symlinkSync('nowhere', repo.path('dangling-link'));

		expect(repo.check().text).toContain('GREEN: 3 changed files,');
	});

	it('starts no strict check without svelte-check, as that would fetch one', () => {
		const repo = repository();
		repo.write({ ...NEXT, 'scripts/types-ratchet.ts': "await Bun.write('.git/fetched', '');\n" });
		rmSync(repo.path('node_modules/.bin/svelte-check'));

		expect(repo.check().code).toBe(2);
		expect(existsSync(repo.path('.git/fetched'))).toBe(false);
	});

	it.each([
		['color.diff', 'always'],
		['color.ui', 'always'],
		['diff.external', 'true']
	])('finds the untested line whatever %s says', (key, value) => {
		const repo = repository();
		repo.git('config', key, value);
		repo.write({
			'src/sign.ts': `${SIGN}export function unused() {\n\treturn 2;\n}\n`
		});

		const { code, text } = repo.check();

		expect(text).toContain('src/sign.ts:');
		expect(text).toContain('no unit test runs changed line');
		expect(code).toBe(1);
	});

	it('is not finished without a merge base, and says how to get one', () => {
		const repo = repository();
		repo.git('update-ref', '-d', 'refs/remotes/origin/main');

		const { code, text } = repo.check();

		expect(text).toContain('NOT FINISHED');
		expect(text).toContain('git fetch origin main');
		expect(code).toBe(2);
	});

	it('is not finished when the code changes under it', () => {
		const repo = repository();
		repo.write(NEXT);
		repo.tool('eslint', `echo '// more' >> src/sign.ts; ${TOOLS.eslint}`);

		const { code, text } = repo.check();

		expect(text).toContain('the code changed during the run');
		expect(text).not.toContain('GREEN');
		expect(code).toBe(2);
	});

	it('is not finished when a program becomes a link to its own text', () => {
		const repo = repository();
		repo.write({ ...NEXT, 'run.sh': 'Logo.svelte' });
		chmodSync(repo.path('run.sh'), 0o755);
		repo.tool('eslint', `ln -sf Logo.svelte run.sh; ${TOOLS.eslint}`);

		const { code, text } = repo.check();

		expect(text).toContain('the code changed during the run');
		expect(code).toBe(2);
	});

	it('finds the untested line of a file git is told not to diff', () => {
		const repo = repository();
		repo.write({
			'.gitattributes': '*.ts -diff\n',
			'src/sign.ts': `${SIGN}export function unused() {\n\treturn 2;\n}\n`
		});

		const { code, text } = repo.check();

		expect(text).toContain('no unit test runs changed line');
		expect(code).toBe(1);
	});

	it('asks no test for a file that only moved', () => {
		const repo = repository();
		repo.write({ 'src/alone.ts': 'export const alone = () => 1;\n' });
		repo.commit('chore: alone');
		repo.git('update-ref', 'refs/remotes/origin/main', 'HEAD');
		repo.git('mv', 'src/alone.ts', 'src/moved.ts');

		expect(repo.check().text).toContain('GREEN');
	});

	it('does not take the coverage of an earlier run', () => {
		const repo = repository();
		repo.write({
			'src/extra.ts': 'export const extra = () => 1;\n',
			'coverage/lcov.info': 'SF:src/extra.ts\nDA:1,1\nend_of_record\n'
		});

		expect(repo.check().text).toContain('src/extra.ts:1  no unit test runs changed line 1');
	});

	it('leaves a checkout alone while another run is in it, and forgets a dead one', () => {
		const repo = repository();
		repo.write(NEXT);
		const lock = '.git/stella-quick-check/running';
		repo.write({ [lock]: String(process.pid) });

		const busy = repo.check();
		expect(busy.text).toContain(`another quick check (process ${process.pid}) is running`);
		expect(busy.code).toBe(2);

		for (const dead of [String(Bun.spawnSync(['true']).pid), '', 'x']) {
			repo.write({ [lock]: dead });
			expect(repo.check().code).toBe(0);
			expect(existsSync(repo.path(lock))).toBe(false);
		}
	});

	it('passes over a repository nested in the checkout, as git does', () => {
		const repo = repository();
		repo.write({ ...NEXT, 'nested/a.ts': 'export const a = 1;\n' });
		repo.git('init', '-q', 'nested');

		expect(repo.check().text).toContain('GREEN: 1 changed file,');
	});

	it.each([
		['HUP', 129],
		['INT', 130],
		['TERM', 143]
	])('leaves nothing behind when SIG%s ends it', (signal, exit) => {
		const repo = repository();
		repo.write(NEXT);
		repo.tool('eslint', 'kill -$SIGNAL $(cat .git/stella-quick-check/running); tail -f /dev/null');

		const { code } = repo.check({ SIGNAL: signal });

		expect(code).toBe(exit);
		expect(existsSync(repo.path('.git/stella-quick-check/running'))).toBe(false);
	});
});

describe('the known green state', () => {
	const GREEN = '.git/stella-quick-check/green';

	it('is kept for this code alone, through a commit', () => {
		const repo = repository();
		repo.write(NEXT);
		repo.check();
		const first = readFileSync(repo.path(GREEN), 'utf8');

		repo.commit('feat: next');
		repo.check();
		expect(readFileSync(repo.path(GREEN), 'utf8')).toBe(first);

		repo.write({ 'notes.md': '# more\n' });
		repo.check();
		expect(readFileSync(repo.path(GREEN), 'utf8')).not.toBe(first);
	});

	it('tells two files from one that holds the text of both', () => {
		const repo = repository();
		repo.write({ ...NEXT, p: 'X', q: 'Y' });
		repo.check();
		const two = readFileSync(repo.path(GREEN), 'utf8');

		rmSync(repo.path('q'));
		repo.write({ p: 'X\0q\0' + '0\0Y' });
		repo.check();

		expect(readFileSync(repo.path(GREEN), 'utf8')).not.toBe(two);
	});

	it.each(['exit 0', 'kill -9 $$'])('is dropped by a run that does not end green (%s)', (body) => {
		const repo = repository();
		repo.write(NEXT);
		repo.check();
		repo.tool('eslint', body);
		repo.check();

		expect(existsSync(repo.path(GREEN))).toBe(false);
	});
});

describe('quick-check.ts with STELLA_LOCK_FROM', () => {
	const locked = () => {
		const repo = repository();
		repo.write({ 'src/twice.test.ts': testOf('twice', 2) });
		const commit = repo.commit('test: twice');
		repo.write({ 'src/twice.ts': 'export const twice = (n: number) => n * 2;\n' });
		return { ...repo, judge: () => repo.check({ STELLA_LOCK_FROM: commit }) };
	};

	it('is green when only the code changed', () => {
		const { code, text } = locked().judge();

		expect(text).toContain('GREEN');
		expect(text).toContain('lock');
		expect(code).toBe(0);
	});

	it.each([
		['changed', (path: string) => writeFileSync(path, testOf('twice', 2) + '// more\n')],
		['deleted', (path: string) => rmSync(path)],
		['renamed', (path: string) => renameSync(path, path.replace('twice.test', 'other.test'))]
	])('is red for a %s test, committed or not', (_, act) => {
		const repo = locked();
		act(repo.path('src/twice.test.ts'));

		const loose = repo.judge();
		expect(loose.text).toContain('lock  src/twice.test.ts');
		expect(loose.code).toBe(1);

		repo.commit('feat: twice');
		const committed = repo.judge();
		expect(committed.text).toContain('lock  src/twice.test.ts');
		expect(committed.code).toBe(1);
	});

	it('is red for what HEAD holds, though the working tree put it back', () => {
		const repo = locked();
		repo.write({
			'src/twice.test.ts': testOf('twice', 3),
			'src/sign.ts': `${SIGN}// @ts-ignore\n`,
			'package.json': '{"version":"1","scripts":{"a":"true"}}'
		});
		repo.commit('feat: twice');
		repo.write({
			'src/twice.test.ts': testOf('twice', 2),
			'src/sign.ts': SIGN,
			'package.json': '{"version":"1","scripts":{"a":"b"}}'
		});

		const { code, text } = repo.judge();

		expect(text).toContain('lock  src/twice.test.ts  HEAD: ');
		expect(text).toContain('lock  src/sign.ts:2  HEAD: ');
		expect(text).toContain('lock  package.json  HEAD: ');
		expect(text).toContain(`git diff "$STELLA_LOCK_FROM" HEAD -- 'src/twice.test.ts'`);
		expect(code).toBe(1);

		repo.commit('fix: put it back');
		expect(repo.judge().code).toBe(0);
	});

	it('names a breach once that is in HEAD and in the working tree', () => {
		const repo = locked();
		repo.write({ 'src/twice.test.ts': `${testOf('twice', 2)}// more\n` });
		repo.commit('feat: twice');

		expect(repo.judge().text).not.toContain('HEAD: ');
	});

	it('is red when HEAD has lost package.json', () => {
		const repo = locked();
		repo.git('rm', '-q', '--cached', 'package.json');
		repo.git('commit', '-q', '-m', 'feat: gone');

		expect(repo.judge().text).toContain('lock  package.json  HEAD: ');
	});

	it('refuses a new file that an import would find instead of a locked fake', () => {
		const repo = repository();
		repo.write({ 'src/testing/clock.ts': 'export const now = 1;\n' });
		const commit = repo.commit('test: clock');
		repo.write({ 'src/testing/clock.tsx': 'export const now = 2;\n' });

		const { code, text } = repo.check({ STELLA_LOCK_FROM: commit });

		expect(text).toContain('lock  src/testing/clock.tsx');
		expect(code).toBe(1);
	});

	it('allows a new test, but not a switched-off one', () => {
		const repo = locked();
		repo.write({ 'src/more.test.ts': testOf('twice', 2) });
		expect(repo.judge().code).toBe(0);

		repo.write({ 'src/more.test.ts': testOf('twice', 2).replace('it(', 'it.skip(') });
		const { code, text } = repo.judge();
		expect(text).toContain('lock  src/more.test.ts:3');
		expect(code).toBe(1);
	});

	it('refuses the untested mark and does not offer it', () => {
		const repo = locked();
		repo.write({ 'src/extra.ts': 'export const extra = () => 1; // untested: no time\n' });
		expect(repo.judge().text).toContain('lock  src/extra.ts:1');

		repo.write({ 'src/extra.ts': 'export const extra = () => 1;\n' });
		const { text } = repo.judge();
		expect(text).toContain('src/extra.ts:1  no unit test runs');
		expect(text).not.toContain('untested:');
	});

	it('tells the version and packages of package.json from what steers the tools', () => {
		const repo = locked();
		repo.write({ 'package.json': '{"version":"2","scripts":{"a":"b"}}' });
		expect(repo.judge().code).toBe(0);

		repo.write({ 'package.json': '{"version":"1","scripts":{"a":"true"}}' });
		expect(repo.judge().text).toContain('lock  package.json');

		repo.write({ 'package.json': '{"version":"1","scripts":{"a":"b"},"imports":{"#lib":"./x"}}' });
		expect(repo.judge().text).toContain('lock  package.json');
	});

	it('is red when the change was undone against main but not against the lock', () => {
		const repo = locked();
		rmSync(repo.path('src/twice.ts'));
		rmSync(repo.path('src/twice.test.ts'));

		const { code, text } = repo.judge();

		expect(text).toContain('lock  src/twice.test.ts');
		expect(code).toBe(1);
	});

	it('is red for a commit it does not know or that is not behind HEAD', () => {
		const repo = locked();
		const unknown = repo.check({ STELLA_LOCK_FROM: 'nosuch' });
		expect(unknown.text).toContain('lock  STELLA_LOCK_FROM');
		expect(unknown.code).toBe(1);

		const ahead = repo.commit('feat: twice');
		repo.git('reset', '-q', '--hard', 'HEAD~1');
		repo.write(NEXT);
		const sideways = repo.check({ STELLA_LOCK_FROM: ahead });
		expect(sideways.text).toContain('not an ancestor of HEAD');
		expect(sideways.code).toBe(1);
	});

	it('is not finished, rather than red, when the check itself fails', () => {
		const repo = locked();
		repo.write({ 'package.json': '{' });

		const { code, text } = repo.judge();

		expect(text).toStartWith('quick check NOT FINISHED');
		expect(code).toBe(2);
	});

	it.each([
		['diff.external', 'true'],
		['color.diff', 'always'],
		['color.ui', 'always']
	])('is not blinded by %s', (key, value) => {
		const repo = locked();
		repo.git('config', key, value);
		repo.write({ 'src/twice.ts': 'export const twice = (n: number) => n * 2; // @ts-ignore\n' });
		repo.commit('feat: twice');

		expect(repo.judge().text).toContain('lock  src/twice.ts:1');
	});

	it('sees an added line of a file git is told not to diff', () => {
		const repo = locked();
		repo.write({ '.git/info/attributes': '*.ts -diff\n', 'src/sign.ts': `${SIGN}// @ts-ignore\n` });

		expect(repo.judge().text).toContain('lock  src/sign.ts:2');
	});

	it('changes nothing without the variable', () => {
		const repo = locked();
		repo.write({ 'src/twice.test.ts': testOf('twice', 2) + '// more\n' });

		expect(repo.check().code).toBe(0);
	});
});
