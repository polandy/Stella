// Runs .claude/hooks/quick-check.ts as Claude Code does, in a throwaway repo with a stand-in for the check.
import { afterAll, describe, expect, it } from 'bun:test';
import {
	chmodSync,
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	utimesSync,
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
import { git, rememberGreen, stateKey } from './quick-check-state';
const dir = git('rev-parse', '--path-format=absolute', '--git-common-dir').trim();
appendFileSync(dir + '/runs', 'x');
const code = Number(readFileSync(dir + '/verdict', 'utf8'));
if (code === 0) rememberGreen(stateKey());
console.log(['quick check GREEN: ok', 'quick check RED: No such file or directory', 'quick check NOT FINISHED: lint'][code]);
process.exit(code);
`;

const BEFORE = '2001-01-01T00:00:00Z';
const LATER = '2099-01-01T00:00:00Z';

function session() {
	const repo = mkdtempSync(join(root, 'repo-'));
	const env: Record<string, string | undefined> = {
		PATH: process.env.PATH,
		TMPDIR: root,
		GIT_CONFIG_GLOBAL: '/dev/null',
		GIT_AUTHOR_NAME: 't',
		GIT_AUTHOR_EMAIL: 't@example.org',
		GIT_COMMITTER_NAME: 't',
		GIT_COMMITTER_EMAIL: 't@example.org'
	};
	const path = (file: string) => join(repo, file);
	/** `at` is the time the reflog shows. */
	const gitAt = (at: string, cwd: string, ...args: string[]) => {
		const dated = { ...env, GIT_COMMITTER_DATE: at };
		const done = Bun.spawnSync(['git', ...args], { cwd, env: dated });
		if (done.exitCode !== 0) throw new Error(done.stderr.toString());
		return done.stdout.toString().trim();
	};
	const git = (...args: string[]) => gitAt(BEFORE, repo, ...args);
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
	return { repo, path, git, gitAt, write, commit, verdict, runs, send, start, stop };
}

// A crash also blocks, so a test of a block names the red.
const RED = 'quick check RED: No such file or directory';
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

	it('keeps the green of a new file when it is committed', () => {
		const s = session();
		s.start();
		s.write('src/new.ts', EDIT);
		s.verdict(0);
		s.stop();
		s.verdict(1);
		s.commit('feat: new');

		expect(s.stop()).toEqual(SILENT);
		expect(s.runs()).toBe(1);
	});

	describe('what makes a state another one', () => {
		/** A session with one more file on main, its own edit found green, and a check that is red from now on. */
		const greenOnce = () => {
			const s = session();
			s.write('src/b.ts', 'export const b = 1;\n');
			s.commit('chore: b');
			s.git('update-ref', 'refs/remotes/origin/main', 'HEAD');
			s.start();
			s.write('src/b.ts', 'export const b = 2;\n');
			s.write('src/a-new.ts', EDIT);
			s.verdict(0);
			expect(s.stop()).toEqual(SILENT);
			s.verdict(1);
			return s;
		};

		it('is not the order in which git lists new and changed files', () => {
			const s = greenOnce();
			s.commit('feat: both');

			expect(s.stop()).toEqual(SILENT);
			expect(s.runs()).toBe(1);
		});

		it('is a file that became executable', () => {
			const s = greenOnce();
			chmodSync(s.path('src/b.ts'), 0o755);

			expect(s.stop().reason).toContain(RED);
		});

		it('is a newer main below the same change', () => {
			const s = greenOnce();
			s.commit('feat: both');
			s.git('checkout', '-q', '-b', 'newer', 'origin/main');
			s.write('src/a.ts', 'export const a = 7;\n');
			s.commit('feat: by someone else');
			s.git('update-ref', 'refs/remotes/origin/main', 'HEAD');
			s.git('checkout', '-q', 'main');
			s.git('merge', '-q', '--no-edit', 'origin/main');

			expect(s.stop().reason).toContain(RED);
		});
	});

	it('does not trust a green from before a document changed, as tests read documents', () => {
		const s = session();
		s.start();
		s.write('src/a.ts', EDIT);
		s.verdict(0);
		s.stop();
		s.write('docs/dev/x.md', '# x\n');
		s.verdict(1);

		expect(s.stop().reason).toContain(RED);
	});

	it('does not trust a green without the lock once the lock is set', () => {
		const s = session();
		s.start();
		s.write('src/a.ts', EDIT);
		s.verdict(0);
		s.stop();
		s.verdict(1);

		expect(s.stop({}, { STELLA_LOCK_FROM: s.git('rev-parse', 'HEAD') }).reason).toContain(RED);
	});

	describe('a green under the lock', () => {
		/** The lock on a second commit, and a green found with it. */
		const greenLocked = (name: (sha: string) => string, tag?: string) => {
			const s = session();
			s.write('src/b.ts', 'export const b = 1;\n');
			s.commit('test: b');
			if (tag) s.git('tag', tag);
			const lock = { STELLA_LOCK_FROM: name(s.git('rev-parse', 'HEAD')) };
			s.start();
			s.write('src/a.ts', EDIT);
			s.verdict(0);
			expect(s.stop({}, lock)).toEqual(SILENT);
			s.verdict(1);
			return { ...s, judge: () => s.stop({}, lock) };
		};

		it('holds while nothing changed', () => {
			expect(greenLocked((sha) => sha).judge()).toEqual(SILENT);
			expect(greenLocked(() => 'HEAD').judge()).toEqual(SILENT);
		});

		it('ends when the name of the lock means another commit', () => {
			const s = greenLocked(() => 'v1', 'v1');
			s.git('tag', '-f', 'v1', 'HEAD~1');

			expect(s.judge().reason).toContain(RED);
		});

		it('ends when the locked commit is no longer behind HEAD', () => {
			const s = greenLocked((sha) => sha);
			s.git('commit', '-q', '--amend', '--only', '-m', 'test: same files');

			expect(s.judge().reason).toContain(RED);
		});

		it('ends when HEAD holds other files, though the working tree is the same', () => {
			const s = greenLocked((sha) => sha);
			s.write('src/a.ts', 'export const a = 8;\n');
			s.commit('feat: a');
			s.write('src/a.ts', EDIT);

			expect(s.judge().reason).toContain(RED);
		});
	});

	describe('a green after an install', () => {
		/** `before` sets the folder up before the session begins, so what it does is not the session's work. */
		const greenInstalled = (before: (s: ReturnType<typeof session>) => void = () => {}) => {
			const s = session();
			s.write('.gitignore', 'node_modules\n');
			s.commit('chore: ignore');
			for (const file of INSTALLED) s.write(file, '1');
			before(s);
			s.start();
			s.write('src/a.ts', EDIT);
			s.verdict(0);
			expect(s.stop()).toEqual(SILENT);
			s.verdict(1);
			return s;
		};
		const INSTALLED = [
			'node_modules/.bin/eslint',
			'node_modules/eslint/package.json',
			'node_modules/@types/bun/package.json',
			'node_modules/eslint/node_modules/ms/package.json'
		];

		it.each(INSTALLED)('ends with another %s', (file) => {
			const s = greenInstalled();
			s.write(file, 'two');

			expect(s.stop().reason).toContain(RED);
		});

		it('ends with a package more or less', () => {
			const more = greenInstalled();
			more.write('node_modules/new/package.json', '1');
			expect(more.stop().reason).toContain(RED);

			const less = greenInstalled();
			rmSync(less.path('node_modules/@types'), { recursive: true });
			expect(less.stop().reason).toContain(RED);
		});

		it('takes a plain file there for no package', () => {
			const s = greenInstalled();
			s.write('node_modules/stray', '1');

			expect(s.stop().reason).toContain(RED);
		});

		it.each(['node_modules/@stray', 'node_modules/.bin'])(
			'is read with %s as a plain file',
			(file) => {
				const s = greenInstalled();
				rmSync(s.path(file), { recursive: true, force: true });
				s.write(file, '1');

				// Nothing else changed, so only noticing the plain file here can end the remembered green.
				expect(s.stop().reason).toContain(RED);
				expect(s.runs()).toBe(2);
			}
		);

		it('is read with links that lead in a circle', () => {
			const s = greenInstalled();
			for (const name of ['one', 'two', '@three'])
				symlinkSync('..', s.path(`node_modules/${name}`));

			expect(s.stop().reason).toContain(RED);
		});

		/** Two scope folders a link may point from and to, and `@z` a link to `@a`. */
		const scopeLink = (s: ReturnType<typeof session>) => {
			s.write('node_modules/@a/p/package.json', '1');
			s.write('node_modules/@b/p/package.json', '1');
			symlinkSync('@a', s.path('node_modules/@z'));
		};
		/** `linked`, whose `node_modules` is a link into a folder the walk has been in. */
		const nestedLink = (s: ReturnType<typeof session>) => {
			s.write('node_modules/linked/package.json', '1');
			symlinkSync('../eslint/node_modules', s.path('node_modules/linked/node_modules'));
		};
		const noBin = (s: ReturnType<typeof session>) =>
			rmSync(s.path('node_modules/.bin'), { recursive: true, force: true });
		const noScope = (s: ReturnType<typeof session>) =>
			rmSync(s.path('node_modules/@types'), { recursive: true, force: true });

		it('ends when a scope link is pointed at another folder, and holds when it is pointed back', () => {
			const s = greenInstalled(scopeLink);
			rmSync(s.path('node_modules/@z'));
			symlinkSync('@b', s.path('node_modules/@z'));
			const retargeted = s.stop();

			rmSync(s.path('node_modules/@z'));
			symlinkSync('@a', s.path('node_modules/@z'));

			expect(retargeted.reason).toContain(RED);
			expect(s.stop()).toEqual(SILENT);
		});

		it('ends when a scope link is removed', () => {
			const s = greenInstalled(scopeLink);
			rmSync(s.path('node_modules/@z'));

			expect(s.stop().reason).toContain(RED);
		});

		it('ends when a nested node_modules link is pointed at another package folder', () => {
			// Both targets are folders the walk has been in, so only the line of the link tells them apart.
			const s = greenInstalled(nestedLink);
			rmSync(s.path('node_modules/linked/node_modules'));
			symlinkSync('../@types', s.path('node_modules/linked/node_modules'));

			expect(s.stop().reason).toContain(RED);
		});

		it('ends when a scope that was there is made a plain file', () => {
			const s = greenInstalled(noScope);
			s.write('node_modules/@types', '1');

			expect(s.stop().reason).toContain(RED);
		});

		it('ends when a .bin that was there is made a plain file', () => {
			const s = greenInstalled(noBin);
			s.write('node_modules/.bin', '1');

			expect(s.stop().reason).toContain(RED);
		});

		it('holds through what a tool keeps there for itself', () => {
			const s = greenInstalled();
			s.write('node_modules/.vite-temp/x.mjs', '1');

			expect(s.stop()).toEqual(SILENT);
			expect(s.runs()).toBe(1);
		});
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
		expect(s.stop().reason).toContain(RED);
	});

	it('sees work that is already committed', () => {
		const s = session();
		s.start();
		s.write('src/a.ts', EDIT);
		s.commit('feat: a');

		expect(s.stop().reason).toContain(RED);
	});

	it('counts a rule document as code while the tests are locked', () => {
		const s = session();
		const lock = { STELLA_LOCK_FROM: s.git('rev-parse', 'HEAD') };
		s.start();
		s.write('CLAUDE.md', '# x\n');

		expect(s.stop()).toEqual(SILENT);
		expect(s.stop({}, lock).reason).toContain(RED);
	});

	it.each(['compact', 'resume'])('remembers the start of the session through %s', (source) => {
		const s = session();
		s.start();
		s.write('src/a.ts', EDIT);
		s.start(source);

		expect(s.stop().reason).toContain(RED);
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

	describe('in another worktree than the session began in', () => {
		const elsewhere = () => {
			const s = session();
			const other = `${s.repo}-other`;
			s.git('worktree', 'add', '-q', '-b', 'other', other);
			writeFileSync(join(other, 'src/a.ts'), 'export const a = 9;\n');
			s.gitAt(BEFORE, other, 'commit', '-qam', 'feat: by someone else');
			const file = join(other, 'src/a.ts');
			return {
				...s,
				other,
				file,
				inside: () =>
					s.send({ hook_event_name: 'Stop', last_assistant_message: 'Done.' }, {}, other)
			};
		};

		it('stays quiet about what was there before, committed or not', () => {
			const s = elsewhere();
			writeFileSync(s.file, EDIT);
			utimesSync(s.file, new Date(BEFORE), new Date(BEFORE));
			s.start();

			expect(s.inside()).toEqual(SILENT);
			expect(s.runs()).toBe(0);
		});

		it('sees a file written since', () => {
			const s = elsewhere();
			s.start();
			writeFileSync(s.file, EDIT);
			utimesSync(s.file, new Date(LATER), new Date(LATER));

			expect(s.inside().reason).toContain(RED);
			expect(s.runs()).toBe(1);
		});

		it('sees a commit made since', () => {
			const s = elsewhere();
			s.start();
			writeFileSync(s.file, EDIT);
			s.gitAt(LATER, s.other, 'commit', '-qam', 'feat: mine');

			expect(s.inside().reason).toContain(RED);
		});

		it('sees a file deleted there', () => {
			const s = elsewhere();
			s.start();
			rmSync(s.file);

			expect(s.inside().reason).toContain(RED);
		});

		describe('without the check, as on an older branch', () => {
			const older = () => {
				const s = elsewhere();
				rmSync(join(s.other, 'scripts/quick-check.ts'));
				s.gitAt(BEFORE, s.other, 'commit', '-qam', 'chore: older');
				s.start();
				return s;
			};

			it('says that changed code was not checked, and lets the agent stop', () => {
				const s = older();
				writeFileSync(s.file, EDIT);
				utimesSync(s.file, new Date(LATER), new Date(LATER));

				const told = s.inside();

				expect(told.systemMessage).toContain('NOT CHECKED');
				expect(told.systemMessage).toContain('scripts/quick-check.ts');
				expect(told.decision).toBeUndefined();
				expect(told.code).toBe(0);
				expect(s.runs()).toBe(0);
			});

			it('stays quiet while nothing changed there', () => {
				expect(older().inside()).toEqual(SILENT);
			});

			it('still blocks on a red project, though nothing changed there', () => {
				const s = older();
				s.write('src/a.ts', EDIT);

				const red = s.inside();

				expect(red.decision).toBe('block');
				expect(red.reason).toContain(RED);
				expect(red.reason).toContain(`Judged in ${s.repo}`);
				expect(red.systemMessage).toBeUndefined();
			});

			it('blocks on a red project and says that the changed code there was not checked', () => {
				const s = older();
				s.write('src/a.ts', EDIT);
				writeFileSync(s.file, EDIT);
				utimesSync(s.file, new Date(LATER), new Date(LATER));

				const both = s.inside();

				expect(both.reason).toContain(RED);
				expect(both.systemMessage).toContain(`NOT CHECKED, ${s.other} has no`);
				expect(s.runs()).toBe(1);
			});

			it('tells both that the project was not run and that the code there was not checked', () => {
				const s = older();
				s.write('src/a.ts', EDIT);
				writeFileSync(s.file, EDIT);
				utimesSync(s.file, new Date(LATER), new Date(LATER));

				const told = s.send(
					{ hook_event_name: 'Stop', last_assistant_message: 'BLOCKED: which name?' },
					{},
					s.other
				);

				expect(told.systemMessage).toContain('not known to be green');
				expect(told.systemMessage).toContain('NOT CHECKED');
				expect(told.decision).toBeUndefined();
			});

			it('leaves alone what was half done there before a session that began there', () => {
				const s = older();
				writeFileSync(s.file, EDIT);
				const id = { session_id: 'there' };
				s.send({ ...id, hook_event_name: 'SessionStart' }, {}, s.other);
				const stop = () =>
					s.send({ ...id, hook_event_name: 'Stop', last_assistant_message: 'Done.' }, {}, s.other);

				expect(stop()).toEqual(SILENT);
				writeFileSync(s.file, 'export const a = 4;\n');
				expect(stop().systemMessage).toContain('NOT CHECKED');
			});
		});

		it('counts the attempts of the session on', () => {
			const s = elsewhere();
			s.start();
			s.write('src/a.ts', EDIT);
			for (let i = 1; i <= 4; i++) s.stop();
			writeFileSync(s.file, EDIT);
			utimesSync(s.file, new Date(LATER), new Date(LATER));

			expect(s.inside().reason).toContain('Stop fixing');
		});
	});

	it('falls back to the project when the session stands outside of it', () => {
		const s = session();
		s.start();
		s.write('src/a.ts', EDIT);

		expect(s.stop({ cwd: tmpdir() }).reason).toContain(RED);
	});

	it.each(['.git', '.git/refs'])('judges the project while the session stands in %s', (folder) => {
		const s = session();
		s.start();
		s.write('src/a.ts', EDIT);

		const red = s.stop({ cwd: s.path(folder) });

		expect(red.reason).toContain(RED);
		expect(red.systemMessage).toBeUndefined();
	});

	it('falls back to the project from a foreign repository without the check', () => {
		const s = session();
		const foreign = mkdtempSync(join(root, 'foreign-'));
		s.gitAt(BEFORE, foreign, 'init', '-q');
		s.start();
		s.write('src/a.ts', EDIT);

		expect(s.stop({ cwd: foreign }).reason).toContain(RED);
	});

	it('still blocks when the check is deleted in the project itself', () => {
		const s = session();
		s.start();
		rmSync(s.path('scripts/quick-check.ts'));

		expect(s.stop().reason).toContain('the tool failed');
	});

	it.each(['{', '{}', '[]', 'null'])(
		'starts from nothing with the damaged memory %j',
		(content) => {
			const s = session();
			s.start();
			s.write('src/a.ts', EDIT);
			s.write('.git/stella-quick-check/session-one.json', content);

			expect(s.stop().reason).toContain(RED);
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

		const id = { session_id: `broken-${s.repo.slice(-6)}` };
		const first = s.stop(id);
		expect(first.decision).toBe('block');
		expect(first.reason).toContain('The Stop hook itself failed');

		const again = s.stop({ ...id, stop_hook_active: true });
		expect(again.code).toBe(1);
		expect(again.decision).toBeUndefined();
		expect(again.stderr).toContain('The Stop hook itself failed');
	});

	it('tells the agent once too when it breaks after a block', () => {
		const s = session();
		s.start(undefined, `late-${s.repo.slice(-6)}`);
		s.write('src/a.ts', EDIT);
		const again = { stop_hook_active: true, session_id: `late-${s.repo.slice(-6)}` };
		expect(s.stop(again).reason).toContain(RED);
		s.write('src/lib/quick-check-hook.ts', 'export const = ;\n');

		expect(s.stop(again).reason).toContain('The Stop hook itself failed');
		expect(s.stop(again).code).toBe(1);
	});

	it('reports unreadable input instead of blocking on it', () => {
		const broken = session().send('no json');

		expect(broken.code).toBe(1);
		expect(broken.stderr).toContain('The Stop hook itself failed');
	});

	it('is wired in the settings, with more time than the check takes', () => {
		const settings = JSON.parse(readFileSync(join(REAL, '.claude/settings.json'), 'utf8'));
		const command = 'cd "$CLAUDE_PROJECT_DIR" && bun .claude/hooks/quick-check.ts';

		expect(settings.hooks.SessionStart[0].hooks[0].command).toBe(command);
		expect(settings.hooks.Stop[0].hooks[0]).toMatchObject({ command, timeout: 300 });
	});

	it('loads no bunfig of the folder the session stands in', () => {
		const s = session();
		const foreign = mkdtempSync(join(root, 'foreign-'));
		writeFileSync(join(foreign, 'bunfig.toml'), 'preload = ["./own.ts"]\n');
		writeFileSync(join(foreign, 'own.ts'), "await Bun.write(import.meta.dir + '/loaded', '');\n");
		s.start();
		s.write('src/a.ts', EDIT);
		const settings = JSON.parse(readFileSync(join(REAL, '.claude/settings.json'), 'utf8'));

		for (const event of ['SessionStart', 'Stop']) {
			const input = { session_id: 'one', cwd: foreign, hook_event_name: event };
			const done = Bun.spawnSync(['sh', '-c', settings.hooks[event][0].hooks[0].command], {
				cwd: foreign,
				env: {
					PATH: `${dirname(process.execPath)}:${process.env.PATH}`,
					TMPDIR: root,
					GIT_CONFIG_GLOBAL: '/dev/null',
					CLAUDE_PROJECT_DIR: s.repo
				},
				stdin: Buffer.from(JSON.stringify(input))
			});
			expect(done.stdout.toString()).toContain(event === 'Stop' ? RED : '');
			expect(done.exitCode).toBe(0);
		}
		expect(existsSync(join(foreign, 'loaded'))).toBe(false);
	});
});
