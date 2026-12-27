// The plan and the full set verdict of ci.yml (docs/dev/08 §8.9): `plan` writes $GITHUB_OUTPUT, `verdict` exits 1 when red.

import { appendFileSync } from 'node:fs';

/** What a `ci` run is for, and so which jobs it runs (docs/dev/08 §8.9). */
export type Mode =
	/** A pull request run or anything unknown: every job. */
	| 'every-push'
	/** A pull request of this repository while `FULL_AT_TURN` is `true`: the costly jobs wait for `fanin/full`. */
	| 'deferred'
	/** The first attempt of a release pull request: only the quick jobs. */
	| 'release-first'
	/** A later attempt of a release pull request: every job. */
	| 'release-full'
	/** A push to main: the costly jobs unless the tree is reused. */
	| 'main'
	/** A push to `fanin/full`: only the costly jobs. */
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
	readonly runAttempt: number;
	/** `vars.FULL_AT_TURN` as given; empty when unset or in a fork. */
	readonly fullAtTurn: string;
}

export interface FullSet {
	readonly ok: boolean;
	readonly message: string;
}

const RELEASE_BRANCH_PREFIX = 'release-please--';
const SWITCH_ON = 'true';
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
		runAttempt: Number.isInteger(attempt) && attempt >= 1 ? attempt : 1,
		fullAtTurn: env.FULL_AT_TURN ?? ''
	};
}

export function ciPlan(context: CiContext): Mode {
	if (context.event === 'push') return PUSH_MODES[context.ref] ?? 'every-push';
	if (context.event !== 'pull_request') return 'every-push';
	const own = context.headRepository !== '' && context.headRepository === context.repository;
	if (own && context.headRef.startsWith(RELEASE_BRANCH_PREFIX)) {
		return context.runAttempt <= 1 ? 'release-first' : 'release-full';
	}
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

/**
 * The verdict of the `full set` job from `toJSON(needs)`: green only when every costly job
 * succeeded, or when the mode this job derives itself says they were not needed.
 */
export function fullSetVerdict(context: CiContext, needs: unknown, runId: string): FullSet {
	const all = record(needs);
	const plan = record(all.plan);
	const planResult = word(plan.result) || 'missing';
	if (planResult !== 'success') {
		return { ok: false, message: `the plan job is ${planResult}, so the full set is unproven` };
	}
	const outputs = record(plan.outputs);
	const mode = ciPlan(context);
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
		return { ok: true, message: 'reused: the same tree already has a green full set' };
	}
	const results = COSTLY_JOBS.map((id) => [id, word(record(all[id]).result) || 'missing']);
	if (results.every(([, result]) => result === 'success')) {
		return { ok: true, message: 'every costly job succeeded on this commit' };
	}
	const list = results.map(([id, result]) => `${id} is ${result}`).join(', ');
	return { ok: false, message: `the costly jobs must succeed on this commit: ${list}` };
}

function plan(): void {
	const mode = ciPlan(contextFromEnv(process.env));
	const costly = costlyRuns(mode, process.env.REUSE ?? '');
	console.log(`ci-full plan: mode ${mode}, costly jobs ${costly ? 'run' : 'skipped'}`);
	const output = process.env.GITHUB_OUTPUT;
	if (!output) throw new Error('GITHUB_OUTPUT is not set');
	appendFileSync(output, `mode=${mode}\ncostly=${costly}\n`);
}

function verdict(): never {
	let needs: unknown;
	try {
		needs = JSON.parse(process.env.NEEDS ?? '');
	} catch {
		needs = undefined;
	}
	const { ok, message } = fullSetVerdict(
		contextFromEnv(process.env),
		needs,
		process.env.RUN_ID ?? ''
	);
	console.log(ok ? `full set: ${message}` : `::error title=full set::${message}`);
	process.exit(ok ? 0 : 1);
}

if (import.meta.main) {
	const command = process.argv[2];
	if (command === 'plan') plan();
	else if (command === 'verdict') verdict();
	else throw new Error(`usage: ci-full.ts plan|verdict, not ${command}`);
}
