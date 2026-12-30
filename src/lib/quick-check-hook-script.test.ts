// Runs .claude/hooks/quick-check.ts as Claude Code does, in a throwaway repo with a stand-in for the check.
import { afterAll, describe, expect, it } from 'bun:test';
import {
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const REAL = join(import.meta.dir, '../..');
const HOOK = '.claude/hooks/quick-check.ts';
const root = realpathSync(mkdtempSync(join(tmpdir(), 'quick-check-hook-')));

afterAll(() => rmSync(root, { recursive: true, force: true }));

// Counts its runs, then answers what `.git/verdict` says; on green it remembers the state as the real one does.
const CHECK = `import { appendFileSync, readFileSync } from 'node:fs';
import { rememberGreen, stateKey } from './quick-check-state';
appendFileSync('.git/runs', 'x');
const code = Number(readFileSync('.git/verdict', 'utf8'));
if (code === 0) rememberGreen(stateKey());
console.log(['quick check GREEN: ok', 'quick check RED: No such file or directory', 'quick check NOT FINISHED: lint'][code]);
process.exit(code);
`;

function session() {
	const repo = mkdtempSync(join(root, 'repo-'));
	const env: Record<string, string | undefined> = {
		PATH: process.env.PATH,
		GIT_CONFIG_GLOBAL: '/dev/null',
		GIT_AUTHOR_NAME: 't',
		GIT_AUTHOR_EMAIL: 't@example.org',
		GIT_COMMITTER_NAME: 't',
		GIT_COMMITTER_EMAIL: 't@example.org'
	};
	const path = (file: string) => join(repo, file);
	const git = (...args: string[]) => {
		const done = Bun.spawnSync(['git', ...args], { cwd: repo, env });
		if (done.exitCode !== 0) throw new Error(done.stderr.toString());
		return done.stdout.toString().trim();
	};
	const write = (file: string, content: string) => {
		mkdirSync(dirname(path(file)), { recursive: true });
		writeFileSync(path(file), content);
	};
	const commit = (message: string) => {
		git('add', '-A');
		git('commit', '-q', '-m', message);
	};
	const verdict = (code: 0 | 1 | 2) => write('.git/verdict', String(code));
	const runs = () =>
		(existsSync(path('.git/runs')) ? readFileSync(path('.git/runs'), 'utf8') : '').length;
	const send = (input: object | string, extra: Record<string, string> = {}, cwd = repo) => {
		const text =
			typeof input === 'string' ? input : JSON.stringify({ session_id: 'one', cwd, ...input });
		const done = Bun.spawnSync([process.execPath, path(HOOK)], {
			cwd: root,
			env: { ...env, CLAUDE_PROJECT_DIR: repo, ...extra },
			stdin: Buffer.from(text)
		});
		const out = done.stdout.toString();
		const { decision, reason, systemMessage } = out ? JSON.parse(out) : {};
		return { code: done.exitCode, decision, reason, systemMessage, stderr: done.stderr.toString() };
	};
	const start = (source = 'startup', id = 'one') =>
		send({ hook_event_name: 'SessionStart', source, session_id: id });
	const stop = (over: object = {}, extra: Record<string, string> = {}) =>
		send(
			{
				hook_event_name: 'Stop',
				stop_hook_active: false,
				last_assistant_message: 'Done.',
				background_tasks: [],
				...over
			},
			extra
		);

	git('init', '-q', '-b', 'main');
	for (const file of [
		HOOK,
		'scripts/quick-check-state.ts',
		'src/lib/quick-check.ts',
		'src/lib/quick-check-hook.ts'
	]) {
		mkdirSync(dirname(path(file)), { recursive: true });
		cpSync(join(REAL, file), path(file));
	}
	write('scripts/quick-check.ts', CHECK);
	write('src/a.ts', 'export const a = 1;\n');
	commit('chore: base');
	git('update-ref', 'refs/remotes/origin/main', 'HEAD');
	verdict(1);
	return { repo, path, git, write, commit, verdict, runs, send, start, stop };
}

const EDIT = 'export const a = 2;\n';
const SILENT = {
	code: 0,
	decision: undefined,
	reason: undefined,
	systemMessage: undefined,
	stderr: ''
};

describe('the Stop hook', () => {
	it('keeps an agent going on red with the failures, and lets it go on green', () => {
		const s = session();
		expect(s.start()).toEqual(SILENT);
		s.write('src/a.ts', EDIT);

		const red = s.stop();
		expect(red.code).toBe(0);
		expect(red.decision).toBe('block');
		expect(red.reason).toContain('quick check RED: No such file or directory');

		s.write('src/a.ts', 'export const a = 3;\n');
		s.verdict(0);
		expect(s.stop({ stop_hook_active: true })).toEqual(SILENT);
		expect(s.runs()).toBe(2);
	});

	it('costs no run when nothing changed since the last green, also once it is committed', () => {
		const s = session();
		s.start();
		s.write('src/a.ts', EDIT);
		s.verdict(0);
		s.stop();
		s.verdict(1);

		expect(s.stop()).toEqual(SILENT);
		s.commit('feat: a');
		expect(s.stop()).toEqual(SILENT);
		expect(s.runs()).toBe(1);
	});

	it('does not trust a green from before a document changed, as tests read documents', () => {
		const s = session();
		s.start();
		s.write('src/a.ts', EDIT);
		s.verdict(0);
		s.stop();
		s.write('docs/dev/x.md', '# x\n');
		s.verdict(1);

		expect(s.stop().decision).toBe('block');
	});

	it('does not trust a green without the lock once the lock is set', () => {
		const s = session();
		s.start();
		s.write('src/a.ts', EDIT);
		s.verdict(0);
		s.stop();
		s.verdict(1);

		expect(s.stop({}, { STELLA_LOCK_FROM: s.git('rev-parse', 'HEAD') }).decision).toBe('block');
	});

	it('stays out of a session that only asks, writes documents or looks at a branch', () => {
		const s = session();
		s.git('checkout', '-q', '-b', 'other');
		s.write('src/a.ts', EDIT);
		s.commit('feat: by someone else');
		s.git('checkout', '-q', 'main');
		s.start();
		expect(s.stop()).toEqual(SILENT);

		s.write('docs/dev/x.md', '# x\n');
		s.write('README.md', '# y\n');
		s.commit('docs: x');
		s.git('checkout', '-q', 'other');
		expect(s.stop()).toEqual(SILENT);
		expect(s.runs()).toBe(0);
	});

	it('leaves alone what was half done before the session', () => {
		const s = session();
		s.write('src/a.ts', EDIT);
		s.start();
		expect(s.stop()).toEqual(SILENT);

		s.write('src/a.ts', 'export const a = 3;\n');
		expect(s.stop().decision).toBe('block');
	});

	it('sees work that is already committed', () => {
		const s = session();
		s.start();
		s.write('src/a.ts', EDIT);
		s.commit('feat: a');

		expect(s.stop().decision).toBe('block');
	});

	it('counts a rule document as code while the tests are locked', () => {
		const s = session();
		const lock = { STELLA_LOCK_FROM: s.git('rev-parse', 'HEAD') };
		s.start();
		s.write('CLAUDE.md', '# x\n');

		expect(s.stop()).toEqual(SILENT);
		expect(s.stop({}, lock).decision).toBe('block');
	});

	it.each(['compact', 'resume'])('remembers the start of the session through %s', (source) => {
		const s = session();
		s.start();
		s.write('src/a.ts', EDIT);
		s.start(source);

		expect(s.stop().decision).toBe('block');
	});

	it('lets a question through without a run', () => {
		const s = session();
		s.start();
		s.write('src/a.ts', EDIT);

		const asked = s.stop({ last_assistant_message: 'Half done.\n\nBLOCKED: which name?' });

		expect(asked.decision).toBeUndefined();
		expect(asked.systemMessage).toContain('not known to be green');
		expect(s.runs()).toBe(0);
	});

	it('gives up after five red attempts and says so, with one run per state', () => {
		const s = session();
		s.start();
		s.write('src/a.ts', EDIT);

		const reasons = [1, 2, 3, 4, 5].map(() => s.stop({ stop_hook_active: true }).reason);
		expect(reasons.map((reason) => String(reason).includes('Stop fixing'))).toEqual([
			false,
			false,
			false,
			false,
			true
		]);

		const sixth = s.stop({ stop_hook_active: true });
		expect(sixth.decision).toBeUndefined();
		expect(sixth.systemMessage).toContain('goes to Claude');
		expect(s.runs()).toBe(1);
	});

	it('does not start counting again for a wake-up with a new prompt id', () => {
		const s = session();
		s.start();
		s.write('src/a.ts', EDIT);
		for (let i = 1; i <= 5; i++) s.stop({ prompt_id: `p${i}` });

		expect(s.stop({ prompt_id: 'p6' }).decision).toBeUndefined();
	});

	it('waits while a subagent works', () => {
		const s = session();
		s.start();
		s.write('src/a.ts', EDIT);

		const waiting = s.stop({
			background_tasks: [{ id: '1', type: 'subagent', status: 'running' }]
		});

		expect(waiting.decision).toBeUndefined();
		expect(waiting.systemMessage).toContain('in the background');
	});

	it('blocks once when the check crashes, then says it was not checked', () => {
		const s = session();
		s.start();
		s.write('src/a.ts', EDIT);
		s.verdict(2);

		expect(s.stop().reason).toContain('the tool failed');
		const again = s.stop({ stop_hook_active: true });
		expect(again.decision).toBeUndefined();
		expect(again.systemMessage).toContain('NOT CHECKED');
	});

	it('takes a check that dies without a word for a crash', () => {
		const s = session();
		s.start();
		s.write('scripts/quick-check.ts', 'process.exit(0);\n');

		expect(s.stop().reason).toContain('the tool failed');
	});

	it('follows the session into another worktree', () => {
		const s = session();
		s.start();
		const other = join(root, `tree-${s.git('rev-parse', '--short', 'HEAD')}-${s.repo.slice(-6)}`);
		s.git('worktree', 'add', '-q', '--detach', other);
		const verdict = join(s.path('.git/worktrees'), other.split('/').at(-1) ?? '');
		expect(existsSync(verdict)).toBe(true);
		const inside = (over: object = {}) =>
			s.send({ hook_event_name: 'Stop', last_assistant_message: 'Done.', ...over }, {}, other);
		expect(inside()).toEqual(SILENT);

		writeFileSync(join(other, 'src/a.ts'), EDIT);
		expect(inside().decision).toBe('block');
	});

	it('falls back to the project when the session stands outside of it', () => {
		const s = session();
		s.start();
		s.write('src/a.ts', EDIT);

		expect(s.stop({ cwd: tmpdir() }).decision).toBe('block');
	});

	it.each(['{', '{}', '[]', 'null'])(
		'starts from nothing with the damaged memory %j',
		(content) => {
			const s = session();
			s.start();
			s.write('src/a.ts', EDIT);
			s.write('.git/stella-quick-check/session-one.json', content);

			expect(s.stop().decision).toBe('block');
		}
	);

	it('keeps a strange session id inside its folder', () => {
		const s = session();
		s.start('startup', '../../../escape');

		expect(existsSync(s.path('.git/stella-quick-check/session-_________escape.json'))).toBe(true);
	});

	it('shows its own failure once to the agent, then to the user, and never loops', () => {
		const s = session();
		s.start();
		s.write('src/lib/quick-check-hook.ts', 'export const = ;\n');

		const first = s.stop();
		expect(first.decision).toBe('block');
		expect(first.reason).toContain('The Stop hook itself failed');

		const again = s.stop({ stop_hook_active: true });
		expect(again.code).toBe(1);
		expect(again.decision).toBeUndefined();
		expect(again.stderr).toContain('The Stop hook itself failed');
	});

	it('reports unreadable input instead of blocking on it', () => {
		const broken = session().send('no json');

		expect(broken.code).toBe(1);
		expect(broken.stderr).toContain('The Stop hook itself failed');
	});

	it('is wired in the settings, with more time than the check takes', () => {
		const settings = JSON.parse(readFileSync(join(REAL, '.claude/settings.json'), 'utf8'));
		const command = 'bun "$CLAUDE_PROJECT_DIR"/.claude/hooks/quick-check.ts';

		expect(settings.hooks.SessionStart[0].hooks[0].command).toBe(command);
		expect(settings.hooks.Stop[0].hooks[0]).toMatchObject({ command, timeout: 300 });
	});
});
