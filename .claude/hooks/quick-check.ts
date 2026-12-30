// SessionStart remembers where a session began; Stop keeps the agent going until the quick check is green (docs/dev/08 §8.4.4).
// The project's modules load inside the try: the agent may have broken them.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

interface Input {
	session_id: string;
	cwd: string;
	hook_event_name: string;
	stop_hook_active?: boolean;
	last_assistant_message?: string;
	background_tasks?: { type: string }[];
}

const CHECK = 'scripts/quick-check.ts';
// Above the check's own limit of 240 s and below the 300 s in the settings: a hook that times out counts as a pass.
const LIMIT_MS = 270_000;

/** The checkout the session stands in, or else the one it began in. */
function enter(cwd: string): void {
	const found = Bun.spawnSync(['git', '-C', cwd, 'rev-parse', '--show-toplevel']);
	const top = found.stdout.toString().trim();
	process.chdir(top && existsSync(join(top, CHECK)) ? top : process.env.CLAUDE_PROJECT_DIR || cwd);
}

async function answer(input: Input): Promise<{ block?: string; message?: string }> {
	enter(input.cwd);
	const state = await import('../../scripts/quick-check-state');
	const rules = await import('../../src/lib/quick-check-hook');

	const isCode = (path: string) =>
		state.lockCommit !== undefined || !(path.startsWith('docs/') || path.endsWith('.md'));
	const uncommitted = () => {
		const hash = createHash('sha256');
		for (const { status, path } of state.changesSince('HEAD')) {
			if (!isCode(path)) continue;
			hash.update(`\0${path}\0`).update(status === 'D' ? 'deleted' : state.contentOf(path));
		}
		return hash.digest('hex');
	};
	const reflog = () =>
		state.git('reflog', 'show', '--format=%H %gs', 'HEAD', '--').split('\n').filter(Boolean);
	const isOwnCode = (entry: string) => {
		const [commit = '', ...said] = entry.split(' ');
		if (!rules.isOwnWork(said.join(' '))) return false;
		const paths = state.git('show', '-m', '--format=', '--name-only', '-z', commit).split('\0');
		return paths.some((path) => path.trim() !== '' && isCode(path.trim()));
	};

	const file = join(
		state.ownFolder(),
		`session-${input.session_id.replaceAll(/[^\w-]/g, '_')}.json`
	);
	const read = () => {
		try {
			const saved = JSON.parse(readFileSync(file, 'utf8'));
			return typeof saved?.memory?.attempts === 'number' ? saved : null;
		} catch {
			return null; // Missing or damaged: then all that is there counts as this session's.
		}
	};
	const saved = read();
	if (input.hook_event_name === 'SessionStart') {
		// `compact` and `resume` arrive with the same id; the beginning stays the beginning.
		const start = { uncommitted: uncommitted(), reflog: reflog().length };
		if (!saved) writeFileSync(file, JSON.stringify({ start, memory: rules.FRESH }));
		return {};
	}

	const start = saved?.start ?? { uncommitted: createHash('sha256').digest('hex'), reflog: 0 };
	const memory = saved?.memory ?? rules.FRESH;
	const entries = reflog();
	const added = entries.slice(0, Math.max(0, entries.length - start.reflog));
	const key = state.stateKey();
	const now = {
		changedCode: uncommitted() !== start.uncommitted || added.some(isOwnCode),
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
	const outcome = rules.beforeRun(now, memory) ?? rules.afterRun(now, memory, check());
	writeFileSync(file, JSON.stringify({ start, memory: outcome.memory }));
	return outcome;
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
	if (input?.hook_event_name === 'Stop' && !input.stop_hook_active) {
		const reason = `${text}\n\nIf you broke it, repair it; then finish. Otherwise end with \`BLOCKED: Stop hook broken\`.`;
		console.log(JSON.stringify({ decision: 'block', reason }));
	} else {
		console.error(text);
		process.exitCode = 1;
	}
}
