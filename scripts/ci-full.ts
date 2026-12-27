// The plan and the full set verdict of ci.yml (docs/dev/08 §8.9): `plan` writes $GITHUB_OUTPUT, `verdict` exits 1 when red.

import { appendFileSync } from 'node:fs';
import { count, field, list, text, textOrNull, type Read } from '../src/lib/ci-reuse';

/** What a `ci` run is for, and so which jobs it runs (docs/dev/08 §8.9). */
export type Mode =
	/** A pull request run or anything unknown: every job. */
	| 'every-push'
	/** A pull request of this repository while `FULL_AT_TURN` is `true`: the costly jobs wait for the merge turn. */
	| 'deferred'
	/** The first attempt of a release pull request while `FULL_AT_TURN` is `release` or `true`: only the quick jobs. */
	| 'release-first'
	/** A later attempt of a release pull request: every job. */
	| 'release-full'
	/** A push to main: the costly jobs unless the tree is reused. */
	| 'main'
	/** A push to `fanin/full`: only the costly jobs; the commit's pull request run proves the quick ones. */
	| 'turn-full'
	/** A push to `fanin/train`: every job. */
	| 'turn-train';

/** The parts of the `github` context and the switch that decide a run. */
export interface CiContext {
	readonly event: string;
	readonly ref: string;
	readonly repository: string;
	/** The pull request's head branch, empty on a push. */
	readonly headRef: string;
	/** The `owner/name` of the pull request's head repository, empty on a push. */
	readonly headRepository: string;
	/** The login that opened the pull request, empty on a push. */
	readonly prAuthor: string;
	readonly runAttempt: number;
	/** `vars.FULL_AT_TURN` as given; empty when unset or in a fork. */
	readonly fullAtTurn: string;
}

export interface FullSet {
	readonly ok: boolean;
	readonly message: string;
}

/** Whether the pull request run of a commit shows every quick job green. */
export interface QuickProof {
	readonly proven: boolean;
	readonly reason: string;
}

/** The branch release-please opens for this single-package repository, and the app that opens it. */
const RELEASE_BRANCH = 'release-please--branches--main--components--stella';
const RELEASE_AUTHOR = 'polandy-release[bot]';
const SWITCH_ON = 'true';
const SWITCH_RELEASE = 'release';
/** The quick jobs a pull request run must show green before a fanin/full run counts. */
const QUICK_JOBS = ['verify', 'pr-check'] as const;
const WORKFLOW = 'ci.yml';
const PUSH_MODES: Readonly<Record<string, Mode>> = {
	'refs/heads/main': 'main',
	'refs/heads/fanin/full': 'turn-full',
	'refs/heads/fanin/train': 'turn-train'
};
const COSTLY_JOBS = ['image', 'e2e'] as const;

/** The context from the step's environment, as `ci.yml` names it; an unreadable attempt counts as the first. */
export function contextFromEnv(env: Readonly<Record<string, string | undefined>>): CiContext {
	const attempt = Number(env.RUN_ATTEMPT ?? '');
	return {
		event: env.EVENT ?? '',
		ref: env.REF ?? '',
		repository: env.REPOSITORY ?? '',
		headRef: env.HEAD_REF ?? '',
		headRepository: env.HEAD_REPOSITORY ?? '',
		prAuthor: env.PR_AUTHOR ?? '',
		runAttempt: Number.isInteger(attempt) && attempt >= 1 ? attempt : 1,
		fullAtTurn: env.FULL_AT_TURN ?? ''
	};
}

export function ciPlan(context: CiContext): Mode {
	if (context.event === 'push') return PUSH_MODES[context.ref] ?? 'every-push';
	if (context.event !== 'pull_request') return 'every-push';
	const own = context.headRepository !== '' && context.headRepository === context.repository;
	const isRelease =
		own && context.headRef === RELEASE_BRANCH && context.prAuthor === RELEASE_AUTHOR;
	const light = context.fullAtTurn === SWITCH_ON || context.fullAtTurn === SWITCH_RELEASE;
	if (isRelease && light) return context.runAttempt <= 1 ? 'release-first' : 'release-full';
	return own && context.fullAtTurn === SWITCH_ON ? 'deferred' : 'every-push';
}

/** Whether the costly jobs run; `reuse` is the main push's verdict of `scripts/ci-reuse.sh`. */
export function costlyRuns(mode: Mode, reuse: string): boolean {
	if (mode === 'deferred' || mode === 'release-first') return false;
	if (mode === 'main') return reuse !== 'true';
	return true;
}

function record(value: unknown): Record<string, unknown> {
	return typeof value === 'object' && value !== null ? { ...value } : {};
}

function word(value: unknown): string {
	return typeof value === 'string' ? value : '';
}

/** Reads the newest pull request run of `sha`: complete, with each quick job green, or unproven. */
export async function quickProof(repo: string, sha: string, read: Read): Promise<QuickProof> {
	const unproven = (reason: string): QuickProof => ({ proven: false, reason });
	if (repo === '' || sha === '') return unproven('no repository or commit argument');
	try {
		const api = `repos/${repo}`;
		const runs = list(
			field(
				await read(
					`${api}/actions/workflows/${WORKFLOW}/runs?head_sha=${sha}&event=pull_request&per_page=100`
				),
				'workflow_runs'
			)
		).filter((run) => text(run, 'event') === 'pull_request' && text(run, 'head_sha') === sha);
		const [newest] = runs.toSorted((a, b) => count(b, 'id') - count(a, 'id'));
		if (newest === undefined) return unproven(`no pull request run of ${sha}`);
		const id = count(newest, 'id');
		const status = text(newest, 'status');
		if (status !== 'completed') return unproven(`pull request run ${id} is ${status}`);
		const answer = await read(`${api}/actions/runs/${id}/jobs?filter=latest&per_page=100`);
		const total = count(answer, 'total_count');
		const jobs = list(field(answer, 'jobs'));
		if (jobs.length !== total) return unproven(`run ${id} lists ${jobs.length} of ${total} jobs`);
		for (const name of QUICK_JOBS) {
			const job = jobs.find((candidate) => text(candidate, 'name') === name);
			const result = job === undefined ? 'missing' : textOrNull(job, 'conclusion');
			if (result !== 'success') return unproven(`pull request run ${id}: ${name} is ${result}`);
		}
		return { proven: true, reason: `pull request run ${id} of ${sha} has green quick jobs` };
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return unproven(message.replace(/\s+/g, ' ').trim());
	}
}

/**
 * The verdict of the `full set` job from `toJSON(needs)`: green only when every costly job
 * succeeded, or when the mode this job derives itself says they were not needed, and every
 * quick job is green on this commit; on `fanin/full` `proof` stands for the quick jobs.
 */
export function fullSetVerdict(
	context: CiContext,
	needs: unknown,
	runId: string,
	proof: QuickProof | null
): FullSet {
	const all = record(needs);
	const plan = record(all.plan);
	const planResult = word(plan.result) || 'missing';
	const mode = ciPlan(context);
	// Without a plan the costly jobs ran, so the run is judged as a full one.
	if (planResult !== 'success') {
		return fullRun(mode, all, proof, ` (the plan job is ${planResult}, so this is a full run)`);
	}
	const outputs = record(plan.outputs);
	const said = word(outputs.mode);
	if (said === 'release-first' && mode === 'release-full') {
		return {
			ok: false,
			message: `only the failed jobs were re-run; start the full run with: gh run rerun ${runId}`
		};
	}
	if (said !== mode) {
		return { ok: false, message: `the plan says ${said || 'nothing'}, but this run is ${mode}` };
	}
	const costly = word(outputs.costly) === 'true' || costlyRuns(mode, word(outputs.reuse));
	if (!costly) {
		if (mode === 'deferred') {
			return {
				ok: true,
				message:
					'the costly jobs run at the merge turn on fanin/full; this check is not the full set'
			};
		}
		if (mode === 'release-first') {
			return {
				ok: false,
				message: `release pull request, first attempt: only the quick jobs ran; start the full run with: gh run rerun ${runId}`
			};
		}
	}
	return costly
		? fullRun(mode, all, proof, '')
		: quickJobs(mode, all, proof, 'reused: the same tree already has a green full set');
}

/** Every costly job must have succeeded, then the quick jobs decide. */
function fullRun(
	mode: Mode,
	all: Record<string, unknown>,
	proof: QuickProof | null,
	why: string
): FullSet {
	const results = COSTLY_JOBS.map((id) => [id, word(record(all[id]).result) || 'missing']);
	if (!results.every(([, result]) => result === 'success')) {
		const listed = results.map(([id, result]) => `${id} is ${result}`).join(', ');
		return { ok: false, message: `the costly jobs must succeed on this commit${why}: ${listed}` };
	}
	return quickJobs(mode, all, proof, 'every costly job succeeded on this commit');
}

/** `verify` of this run, or on `fanin/full` the proof from the commit's pull request run. */
function quickJobs(
	mode: Mode,
	all: Record<string, unknown>,
	proof: QuickProof | null,
	done: string
): FullSet {
	if (mode === 'turn-full') {
		if (proof === null || !proof.proven) {
			const reason = proof?.reason ?? 'not read';
			return { ok: false, message: `the quick jobs are unproven for this commit: ${reason}` };
		}
		return { ok: true, message: `${done}; ${proof.reason}` };
	}
	const verify = word(record(all.verify).result) || 'missing';
	if (verify !== 'success') {
		return {
			ok: false,
			message: `the quick jobs must succeed on this commit: verify is ${verify}`
		};
	}
	return { ok: true, message: done };
}

/** Answers one GitHub API path through `gh api`, or throws. */
export async function ghRead(path: string): Promise<unknown> {
	const proc = Bun.spawn(['gh', 'api', path], { stdout: 'pipe', stderr: 'pipe' });
	const [out, err, code] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited
	]);
	if (code !== 0) throw new Error(`gh api ${path} failed: ${err}`);
	return JSON.parse(out);
}

function plan(): void {
	const mode = ciPlan(contextFromEnv(process.env));
	const costly = costlyRuns(mode, process.env.REUSE ?? '');
	console.log(`ci-full plan: mode ${mode}, costly jobs ${costly ? 'run' : 'skipped'}`);
	const output = process.env.GITHUB_OUTPUT;
	if (!output) throw new Error('GITHUB_OUTPUT is not set');
	appendFileSync(output, `mode=${mode}\ncostly=${costly}\n`);
}

async function verdict(): Promise<never> {
	let needs: unknown;
	try {
		needs = JSON.parse(process.env.NEEDS ?? '');
	} catch {
		needs = undefined;
	}
	const context = contextFromEnv(process.env);
	const proof =
		ciPlan(context) === 'turn-full'
			? await quickProof(context.repository, process.env.SHA ?? '', ghRead)
			: null;
	const { ok, message } = fullSetVerdict(context, needs, process.env.RUN_ID ?? '', proof);
	console.log(ok ? `full set: ${message}` : `::error title=full set::${message}`);
	process.exit(ok ? 0 : 1);
}

if (import.meta.main) {
	const command = process.argv[2];
	if (command === 'plan') plan();
	else if (command === 'verdict') await verdict();
	else throw new Error(`usage: ci-full.ts plan|verdict, not ${command}`);
}
