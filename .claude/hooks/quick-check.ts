// SessionStart remembers where a session began; Stop keeps the agent going until the quick check is green (docs/dev/08 §8.4.4).
// The project's modules load inside the try: the agent may have broken them.

import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

interface Input {
	session_id: string;
	cwd: string;
	hook_event_name: string;
	stop_hook_active?: boolean;
	last_assistant_message?: string;
	background_tasks?: { type: string }[];
}

interface Session {
	readonly start: { at: number; root: string; uncommitted: string; reflog: number };
	readonly memory: import('../../src/lib/quick-check-hook').Memory;
}

const CHECK = 'scripts/quick-check.ts';
// Above the check's own limit of 240 s and below the 300 s in the settings: a hook that times out counts as a pass.
const LIMIT_MS = 270_000;

/** Goes to the checkout the session stands in, or else to the project; says whether it is a worktree without the check. */
function enter(cwd: string): { lacksCheck: boolean } {
	const project = process.env.CLAUDE_PROJECT_DIR || cwd;
	const ask = (folder: string, ...what: string[]) =>
		Bun.spawnSync(['git', '-C', folder, 'rev-parse', '--path-format=absolute', ...what])
			.stdout.toString()
			.trim();
	const top = ask(cwd, '--show-toplevel');
	const hasCheck = top !== '' && existsSync(join(top, CHECK));
	const isWorktree =
		top !== ask(project, '--show-toplevel') &&
		ask(cwd, '--git-common-dir') === ask(project, '--git-common-dir');
	process.chdir(top && (hasCheck || isWorktree) ? top : project);
	return { lacksCheck: !hasCheck && isWorktree };
}

async function answer(input: Input): Promise<{ block?: string; message?: string }> {
	const { lacksCheck } = enter(input.cwd);
	const state = await import('../../scripts/quick-check-state');
	const rules = await import('../../src/lib/quick-check-hook');

	const isCode = (path: string) =>
		state.lockCommit !== undefined || !(path.startsWith('docs/') || path.endsWith('.md'));
	const uncommitted = () => state.changesSince('HEAD').filter(({ path }) => isCode(path));
	/** Newest first: commit, second, what was done. */
	const reflog = () =>
		state
			.git('reflog', 'show', '--date=unix', '--format=%H %gd %gs', 'HEAD', '--')
			.split('\n')
			.map((line) => /^(\w+) \S*@\{(\d+)\} (.*)$/.exec(line))
			.flatMap((found) => (found ? [{ commit: found[1]!, at: Number(found[2]), did: found[3]! }] : []));
	const isOwnCode = ({ commit, did }: { commit: string; did: string }) => {
		if (!rules.isOwnWork(did)) return false;
		const paths = state.git('show', '-m', '--format=', '--name-only', '-z', commit).split('\0');
		return paths.some((path) => path.trim() !== '' && isCode(path.trim()));
	};

	// In the shared git directory: a session that moves to another worktree keeps its attempts.
	const shared = state.git('rev-parse', '--path-format=absolute', '--git-common-dir').trim();
	const folder = join(shared, 'stella-quick-check');
	mkdirSync(folder, { recursive: true });
	const file = join(folder, `session-${input.session_id.replaceAll(/[^\w-]/g, '_')}.json`);
	const read = (): Session | null => {
		try {
			const saved = JSON.parse(readFileSync(file, 'utf8'));
			return typeof saved?.memory?.attempts === 'number' && saved.start ? saved : null;
		} catch {
			return null; // Missing or damaged: then all that is there counts as this session's.
		}
	};
	const saved = read();
	const root = process.cwd();
	if (input.hook_event_name === 'SessionStart') {
		// `compact` and `resume` arrive with the same id; the beginning stays the beginning.
		const at = Date.now() / 1000;
		const start = { at, root, uncommitted: state.hashOf(uncommitted()), reflog: reflog().length };
		if (!saved) writeFileSync(file, JSON.stringify({ start, memory: rules.FRESH }));
		return {};
	}

	const { start, memory } = saved ?? {
		start: { at: 0, root: '', uncommitted: '', reflog: 0 },
		memory: rules.FRESH
	};
	const changedHere = () => {
		const entries = reflog();
		if (start.root === root) {
			const added = entries.slice(0, Math.max(0, entries.length - start.reflog));
			return state.hashOf(uncommitted()) !== start.uncommitted || added.some(isOwnCode);
		}
		// Not where the session began, so only the time tells its work from what was there.
		const isNew = ({ status, path }: { status: string; path: string }) =>
			status === 'D' || lstatSync(path).mtimeMs / 1000 >= start.at;
		return uncommitted().some(isNew) || entries.some((e) => e.at >= start.at && isOwnCode(e));
	};
	const key = state.stateKey();
	const now = {
		changedCode: changedHere(),
		green: state.isKnownGreen(key),
		state: key,
		answer: input.last_assistant_message ?? '',
		background: (input.background_tasks ?? []).map((task) => task.type)
	};
	const check = () => {
		const ran = Bun.spawnSync([process.execPath, CHECK], { timeout: LIMIT_MS });
		const text = `${ran.stdout.toString()}${ran.stderr.toString()}`.trim().slice(0, 7000);
		return { code: ran.exitCode, text };
	};
	const missing = `Quick check: NOT CHECKED, ${root} has no ${CHECK}.`;
	const outcome =
		rules.beforeRun(now, memory) ??
		(lacksCheck ? { memory, message: missing } : rules.afterRun(now, memory, check()));
	writeFileSync(file, JSON.stringify({ start, memory: outcome.memory }));
	return outcome;
}

/** True once per session: a mark outside the project, which may be what is broken. */
function isFirstFailure(session: string): boolean {
	try {
		const mark = `stella-stop-hook-failed-${session.replaceAll(/[^\w-]/g, '_')}`;
		writeFileSync(join(tmpdir(), mark), '', { flag: 'wx' });
		return true;
	} catch {
		return false;
	}
}

let input: Input | null = null;
try {
	input = JSON.parse(await Bun.stdin.text()) as Input;
	const { block, message } = await answer(input);
	// JSON, not exit code 2: that is ignored when the text contains "No such file".
	if (block) console.log(JSON.stringify({ decision: 'block', reason: block }));
	else if (message) console.log(JSON.stringify({ systemMessage: message }));
} catch (error) {
	const text = `The Stop hook itself failed, the code is NOT checked: ${error}`;
	if (input?.hook_event_name === 'Stop' && isFirstFailure(input.session_id)) {
		const reason = `${text}\n\nIf you broke it, repair it; then finish. Otherwise end with \`BLOCKED: Stop hook broken\`.`;
		console.log(JSON.stringify({ decision: 'block', reason }));
	} else {
		console.error(text);
		process.exitCode = 1;
	}
}
