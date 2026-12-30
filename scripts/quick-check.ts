// Checks only what the branch and the working tree changed against origin/main (docs/dev/08 §8.4.3); rules in src/lib/quick-check.ts and quick-check-lock.ts.

import { spawn } from 'node:child_process';
import { existsSync, linkSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { join } from 'node:path';
import {
	addedLines,
	parseLcov,
	untestedProblems,
	type ChangedFile
} from '../src/lib/changed-coverage';
import * as check from '../src/lib/quick-check';
import { lockFailures, lockStep } from '../src/lib/quick-check-lock';
import {
	changesSince,
	contentOf,
	diff,
	forgetGreen,
	git,
	isBehindHead,
	lockCommit,
	mergeBase,
	ownFolder,
	rememberGreen,
	resolveCommit,
	stateKey,
	untracked
} from './quick-check-state';

const LIMIT_MS = Number(process.env.QUICK_CHECK_TIMEOUT_MS ?? 240_000);
const started = performance.now();

function stop(why: string): never {
	console.log(`quick check NOT FINISHED, this is not green: ${why}`);
	process.exit(2);
}

const groups = new Set<number>();
const killAll = () => {
	for (const pid of groups) {
		try {
			process.kill(-pid, 'SIGKILL');
		} catch {
			groups.delete(pid); // The group has already ended.
		}
	}
};

let timedOut = false;
const logs: string[] = [];

/** Runs a tool in its own process group, so that the time limit ends its children too. */
function run(command: string, args: readonly string[], extra = {}): Promise<check.Ran> {
	return new Promise((done) => {
		if (timedOut) return done({ code: null, out: '', stdout: '', broke: 'timed out' });
		const env = { ...process.env, NO_COLOR: '1', FORCE_COLOR: undefined, ...extra };
		const child = spawn(command, args, { detached: true, env, stdio: ['ignore', 'pipe', 'pipe'] });
		const [all, stdout]: [Buffer[], Buffer[]] = [[], []];
		const end = (code: number | null, broke?: string) => {
			if (child.pid) groups.delete(child.pid);
			const out = Buffer.concat(all).toString();
			logs.push(`$ ${command} ${args.join(' ')}\n${out}\n[exit ${code ?? broke}]\n`);
			done({ code, out, stdout: Buffer.concat(stdout).toString(), ...(broke && { broke }) });
		};
		if (child.pid) groups.add(child.pid);
		child.stdout.on('data', (chunk: Buffer) => all.push(chunk) && stdout.push(chunk));
		child.stderr.on('data', (chunk: Buffer) => all.push(chunk));
		child.on('error', (error) => end(null, `cannot start (${error.message})`));
		child.on('close', (code, signal) => {
			if (signal) end(null, timedOut ? 'timed out' : `killed by ${signal}`);
			else end(code);
		});
	});
}

const tool = (name: string, ...args: string[]) => run(join('node_modules/.bin', name), args);

/** The lines written since the commit; `renames` is `-M` to follow a moved file or `--no-renames`. */
function writtenSince(commit: string, renames: string): ChangedFile[] {
	const tracked = addedLines(
		diff('-U0', '--text', renames, '--src-prefix=a/', '--dst-prefix=b/', commit)
	);
	return [
		...[...tracked].map(([path, lines]) => ({ path, text: String(contentOf(path)), lines })),
		...untracked().map((path) => {
			const text = String(contentOf(path));
			return { path, text, lines: text.split('\n').map((_, i) => i + 1) };
		})
	];
}

function judgeLock(name: string): check.Step {
	const about = (text: string) =>
		lockStep([{ where: 'STELLA_LOCK_FROM', text, alone: `git log -1 ${check.quote(name)}` }]);
	const commit = resolveCommit(name);
	if (commit === null) return about(`"${name}" is not a commit here`);
	if (!isBehindHead(commit)) return about(`"${name}" is not an ancestor of HEAD`);
	const inTree = git('ls-tree', '-r', '-z', '--name-only', commit).split('\0');
	const steering = (text: string) =>
		JSON.stringify({ ...JSON.parse(text), version: 0, dependencies: 0, devDependencies: 0 });
	const locked = steering(git('show', `${commit}:package.json`));

	const now = existsSync('package.json') ? steering(readFileSync('package.json', 'utf8')) : '';
	const written = writtenSince(commit, '--no-renames');
	const here = lockFailures(changesSince(commit), written, now !== locked, inTree);

	const options = ['--no-renames', '--src-prefix=a/', '--dst-prefix=b/', commit, 'HEAD'];
	const committed = check.parseNameStatus(diff('--name-status', '-z', ...options));
	const atHead = (path: string) => git('show', `HEAD:${path}`);
	const inHead = lockFailures(
		committed,
		[...addedLines(diff('-U0', '--text', ...options))].map(([path, lines]) => ({
			path,
			text: atHead(path),
			lines
		})),
		committed.some(({ path, status }) => {
			if (path !== 'package.json') return false;
			return status === 'D' || steering(atHead(path)) !== locked;
		}),
		inTree
	);
	const fileOf = ({ where }: check.Failure) => where.replace(/:\d+$/, '');
	const known = new Set(here.map(fileOf));
	const onlyThere = inHead.filter((failure) => !known.has(fileOf(failure)));
	return lockStep([
		...here,
		...onlyThere.map((failure) => ({
			where: failure.where,
			text: `HEAD: ${failure.text}, and commit that`,
			alone: failure.alone.replace(' -- ', ' HEAD -- ')
		}))
	]);
}

/** One run per checkout: they would share the coverage report. Returns the holder's pid if there is one. */
function claim(file: string): number | null {
	const mine = `${file}.${process.pid}`;
	writeFileSync(mine, String(process.pid));
	try {
		linkSync(mine, file); // Fails if it exists, and never shows a file without its pid.
	} catch {
		const holder = Number(readFileSync(file, 'utf8'));
		if (isAlive(holder)) return holder;
		writeFileSync(file, String(process.pid));
	} finally {
		rmSync(mine);
	}
	return null;
}

function isAlive(pid: number): boolean {
	try {
		return pid > 0 && process.kill(pid, 0);
	} catch {
		return false;
	}
}

process.chdir(git('rev-parse', '--show-toplevel').trim());
const root = process.cwd();
const own = ownFolder();
const log = join(own, 'last.log');
const REPORT = 'coverage/lcov.info';
const coverageTo = (dir: string) => [
	'--only-failures',
	'--coverage',
	'--coverage-reporter=lcov',
	`--coverage-dir=${dir}`
];

async function formatting(files: readonly string[]): Promise<check.Step[]> {
	const ignored = existsSync('.prettierignore')
		? git('ls-files', '-zcoi', '--exclude-from=.prettierignore', '--', ...files).split('\0')
		: [];
	const judged = files.filter((path) => !ignored.includes(path));
	return judged.length > 0
		? [check.formatStep(await tool('prettier', '--check', '--', ...judged))]
		: [];
}

async function linting(files: readonly string[]): Promise<check.Step[]> {
	if (files.length === 0) return [];
	// Not `--quiet`: that leaves clean files out of the result, so their count would prove nothing.
	const options = ['--no-warn-ignored', '--format', 'json', '--'];
	return [check.lintStep(await tool('eslint', ...options, ...files), root)];
}

async function typing(): Promise<check.Step[]> {
	const sync = await tool('svelte-kit', 'sync');
	if (sync.code !== 0) return [check.crashed('types', sync)];
	// The ratchet calls `bunx`, which would fetch a missing tool.
	if (!existsSync('node_modules/.bin/svelte-check')) {
		return [check.typesStep(await tool('svelte-check'))];
	}
	const options = ['--tsconfig', './tsconfig.json', '--output', 'machine', '--threshold', 'error'];
	return Promise.all([
		tool('svelte-check', ...options).then(check.typesStep),
		run(process.execPath, ['scripts/types-ratchet.ts']).then(check.strictStep)
	]);
}

// These read files or start processes, so no import leads from a change to them.
const READS = /readdirSync|readFileSync|Glob\(|ls-files|Bun\.file|Bun\.spawn|spawnSync/;

function guards(): string[] {
	const tests = [...git('ls-files', '-z').split('\0'), ...untracked()].filter(
		(path) =>
			/^(?:src|eslint-rules)\/.*\.test\.ts$|^scripts\/[^/]*\.test\.ts$/.test(path) &&
			existsSync(path)
	);
	return tests
		.filter((path) => /^src\/[^/]+$/.test(path) || READS.test(readFileSync(path, 'utf8')))
		.map((path) => `./${path}`);
}

async function testing(suite: boolean, base: string): Promise<check.Step[]> {
	const guardReport = join(own, 'guards');
	for (const old of ['coverage', guardReport]) rmSync(join(old, 'lcov.info'), { force: true });
	const step = async (name: string, ...args: string[]) =>
		// In CI mode bun refuses `.only`, which would hide the other tests.
		check.bunTestStep(name, await run(process.execPath, ['test', ...args], { CI: 'true' }), root);
	const all = ['src', 'eslint-rules', ...coverageTo('coverage')];
	const steps = await Promise.all(
		suite
			? [step('suite', `--parallel=${Math.min(6, cpus().length)}`, ...all)]
			: [
					step('affected', `--changed=${base}`, ...all),
					step('guards', ...guards(), ...coverageTo(guardReport))
				]
	);
	// Without an affected test there is no report; the guards' one then shows what no test loads.
	if (!existsSync(REPORT) && existsSync(join(guardReport, 'lcov.info'))) {
		mkdirSync('coverage', { recursive: true });
		writeFileSync(REPORT, readFileSync(join(guardReport, 'lcov.info')));
	}
	// Failing tests may leave no report; they are what to fix first.
	if (!existsSync(REPORT) && check.exitCodeOf(steps) === 1) return steps;
	return [...steps, covering(base)];
}

function covering(base: string): check.Step {
	try {
		const coverage = parseLcov(readFileSync(REPORT, 'utf8'));
		const problems = untestedProblems(writtenSince(base, '-M'), coverage);
		return check.coverageStep(problems, lockCommit !== undefined);
	} catch (error) {
		return check.crashed('coverage', { code: 1, out: String(error), stdout: '' });
	}
}

function unchecked(
	suite: boolean,
	steps: readonly check.Step[],
	changes: readonly check.Change[]
): string {
	const list = Bun.spawnSync(['bash', '.claude/skills/feature-review/affected-specs.sh']);
	const specs = list.stdout.toString().split('\n').filter(Boolean).length;
	const e2e = list.exitCode === 0 ? `affected-specs.sh lists ${specs}` : 'affected specs unknown';
	const coverage = steps.some((step) => step.name === 'coverage') ? '' : 'coverage, ';
	return `${coverage}${suite ? '' : 'the whole unit suite, '}e2e (${e2e}), ${['pr-check', ...check.uncheckedJobs(changes)].join(', ')}`;
}

async function main(): Promise<number> {
	const base = mergeBase();
	if (base === null) stop('no merge base with origin/main; run `git fetch origin main`');
	const before = stateKey();
	forgetGreen();
	const changes = changesSince(base);
	const lock = lockCommit === undefined ? [] : [judgeLock(lockCommit)];
	if (changes.length === 0 && check.exitCodeOf(lock) === 0) {
		console.log(`quick check: nothing changed, nothing checked (against ${base.slice(0, 8)}).`);
		return 0;
	}
	const plan = check.planFor(changes);
	const steps = [
		...lock,
		...(
			await Promise.all([
				formatting(plan.format),
				linting(plan.lint),
				plan.types ? typing() : [],
				testing(plan.suite, base)
			])
		).flat()
	];
	writeFileSync(log, logs.join('\n'));
	const code = check.exitCodeOf(steps);
	if (code === 0) {
		if (stateKey() !== before) stop('the code changed during the run; run it again');
		rememberGreen(before);
	}
	const facts = {
		diff: changes.map((change) => change.path),
		locked: lockCommit !== undefined,
		unchecked: unchecked(plan.suite, steps, changes),
		log,
		seconds: Math.round((performance.now() - started) / 1000)
	};
	console.log(check.render(steps, facts));
	return code;
}

const running = join(own, 'running');
const holder = claim(running);
if (holder !== null) stop(`another quick check (process ${holder}) is running here`);
process.on('exit', () => {
	killAll();
	rmSync(running, { force: true });
});
process.on('SIGHUP', () => process.exit(129));
process.on('SIGINT', () => process.exit(130));
process.on('SIGTERM', () => process.exit(143));
setTimeout(() => {
	timedOut = true;
	killAll();
}, LIMIT_MS).unref();
process.exit(await main().catch((error) => stop(String(error))));
