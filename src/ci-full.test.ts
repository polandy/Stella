import { describe, expect, it } from 'bun:test';
import {
	ciPlan,
	contextFromEnv,
	costlyRuns,
	fullSetVerdict,
	type CiContext
} from '../scripts/ci-full';

const REPO = 'acme/app';
const RUN_ID = '4242';

const pr = (change: Partial<CiContext> = {}): CiContext => ({
	event: 'pull_request',
	ref: 'refs/pull/7/merge',
	repository: REPO,
	headRef: 'feat/x',
	headRepository: REPO,
	runAttempt: 1,
	fullAtTurn: '',
	...change
});

const push = (ref: string, change: Partial<CiContext> = {}): CiContext => ({
	event: 'push',
	ref,
	repository: REPO,
	headRef: '',
	headRepository: '',
	runAttempt: 1,
	fullAtTurn: '',
	...change
});

const RELEASE = 'release-please--branches--main--components--stella';

describe('ciPlan', () => {
	it('an ordinary pull request runs everything while the switch is not exactly true', () => {
		for (const fullAtTurn of ['', 'false', 'TRUE', 'yes', ' true', '1']) {
			expect(ciPlan(pr({ fullAtTurn }))).toBe('every-push');
		}
	});

	it('the switch defers the costly jobs of a pull request from this repository', () => {
		expect(ciPlan(pr({ fullAtTurn: 'true' }))).toBe('deferred');
	});

	it('a fork runs everything even if it somehow saw the switch', () => {
		expect(ciPlan(pr({ fullAtTurn: 'true', headRepository: 'mallory/app' }))).toBe('every-push');
	});

	it('the first run of a release pull request runs only the quick jobs, the second everything', () => {
		expect(ciPlan(pr({ headRef: RELEASE }))).toBe('release-first');
		expect(ciPlan(pr({ headRef: RELEASE, runAttempt: 2 }))).toBe('release-full');
		expect(ciPlan(pr({ headRef: RELEASE, runAttempt: 3 }))).toBe('release-full');
	});

	it('the release rule holds with the switch on too', () => {
		expect(ciPlan(pr({ headRef: RELEASE, fullAtTurn: 'true' }))).toBe('release-first');
		expect(ciPlan(pr({ headRef: RELEASE, fullAtTurn: 'true', runAttempt: 2 }))).toBe(
			'release-full'
		);
	});

	it('a fork or a similar name is no release pull request', () => {
		expect(ciPlan(pr({ headRef: RELEASE, headRepository: 'mallory/app' }))).toBe('every-push');
		for (const headRef of ['release-please-main', 'xrelease-please--main', 'release-please']) {
			expect(ciPlan(pr({ headRef }))).toBe('every-push');
		}
	});

	it('names the refs of a push', () => {
		expect(ciPlan(push('refs/heads/main'))).toBe('main');
		expect(ciPlan(push('refs/heads/fanin/full'))).toBe('turn-full');
		expect(ciPlan(push('refs/heads/fanin/train'))).toBe('turn-train');
		expect(ciPlan(push('refs/heads/fanin/full', { fullAtTurn: 'true' }))).toBe('turn-full');
	});

	it('anything unknown runs everything', () => {
		expect(ciPlan(push('refs/heads/other'))).toBe('every-push');
		expect(ciPlan(push('refs/heads/fanin/fullx'))).toBe('every-push');
		expect(ciPlan(pr({ event: 'workflow_dispatch' }))).toBe('every-push');
	});
});

describe('costlyRuns', () => {
	it('skips the costly jobs only when deferred, at a release first run, or reused on main', () => {
		expect(costlyRuns('every-push', '')).toBe(true);
		expect(costlyRuns('turn-full', '')).toBe(true);
		expect(costlyRuns('turn-train', '')).toBe(true);
		expect(costlyRuns('release-full', '')).toBe(true);
		expect(costlyRuns('deferred', '')).toBe(false);
		expect(costlyRuns('release-first', '')).toBe(false);
		expect(costlyRuns('main', 'true')).toBe(false);
		for (const reuse of ['', 'false', 'TRUE', 'yes']) expect(costlyRuns('main', reuse)).toBe(true);
	});
});

const job = (result: string, outputs: Record<string, string> = {}) => ({ result, outputs });
const needs = (
	mode: string,
	image = 'success',
	e2e = 'success',
	plan: Record<string, string> = {},
	planResult = 'success'
) => ({
	plan: job(planResult, {
		mode,
		costly: String(costlyRuns(mode as never, plan.reuse ?? '')),
		...plan
	}),
	image: job(image),
	e2e: job(e2e)
});

const verdict = (context: CiContext, given: unknown) => fullSetVerdict(context, given, RUN_ID);

describe('fullSetVerdict', () => {
	it('green when every costly job succeeded', () => {
		expect(verdict(pr(), needs('every-push')).ok).toBe(true);
		expect(verdict(push('refs/heads/fanin/full'), needs('turn-full')).ok).toBe(true);
		expect(verdict(push('refs/heads/fanin/train'), needs('turn-train')).ok).toBe(true);
		expect(verdict(push('refs/heads/main'), needs('main')).ok).toBe(true);
	});

	it('red when a costly job was skipped, failed or cancelled, never green by a skip', () => {
		for (const [image, e2e] of [
			['skipped', 'skipped'],
			['success', 'skipped'],
			['skipped', 'success'],
			['failure', 'success'],
			['success', 'cancelled'],
			['', 'success']
		]) {
			const result = verdict(pr(), needs('every-push', image, e2e));
			expect(result).toEqual({
				ok: false,
				message: `the costly jobs must succeed on this commit: image is ${image || 'missing'}, e2e is ${e2e || 'missing'}`
			});
		}
	});

	it('red when a costly job is missing from needs', () => {
		const given = needs('every-push');
		const { e2e: _dropped, ...rest } = given;
		expect(verdict(pr(), rest)).toEqual({
			ok: false,
			message: 'the costly jobs must succeed on this commit: image is success, e2e is missing'
		});
	});

	it('red when the plan job did not succeed', () => {
		const given = needs('every-push', 'skipped', 'skipped', {}, 'failure');
		expect(verdict(pr(), given)).toEqual({
			ok: false,
			message: 'the plan job is failure, so the full set is unproven'
		});
	});

	it('red when the plan named a mode this job does not derive itself', () => {
		const given = needs('deferred', 'skipped', 'skipped');
		expect(verdict(pr(), given)).toEqual({
			ok: false,
			message: 'the plan says deferred, but this run is every-push'
		});
	});

	it('a deferred pull request run passes only as the deferred check, never as the full set', () => {
		const context = pr({ fullAtTurn: 'true' });
		expect(verdict(context, needs('deferred', 'skipped', 'skipped'))).toEqual({
			ok: true,
			message: 'the costly jobs run at the merge turn on fanin/full; this check is not the full set'
		});
	});

	it('red at the first run of a release pull request, with the command for the full run', () => {
		const context = pr({ headRef: RELEASE });
		expect(verdict(context, needs('release-first', 'skipped', 'skipped'))).toEqual({
			ok: false,
			message: `release pull request, first attempt: only the quick jobs ran; start the full run with: gh run rerun ${RUN_ID}`
		});
	});

	it('re-running only the failed full set of a release pull request asks for the whole run', () => {
		const context = pr({ headRef: RELEASE, runAttempt: 2 });
		expect(verdict(context, needs('release-first', 'skipped', 'skipped'))).toEqual({
			ok: false,
			message: `only the failed jobs were re-run; start the full run with: gh run rerun ${RUN_ID}`
		});
	});

	it('the second attempt of a release pull request needs every costly job', () => {
		const context = pr({ headRef: RELEASE, runAttempt: 2 });
		expect(verdict(context, needs('release-full')).ok).toBe(true);
		expect(verdict(context, needs('release-full', 'skipped', 'skipped')).ok).toBe(false);
	});

	it('main skips the costly jobs only on a reuse verdict of exactly true', () => {
		const main = push('refs/heads/main');
		expect(verdict(main, needs('main', 'skipped', 'skipped', { reuse: 'true' }))).toEqual({
			ok: true,
			message: 'reused: the same tree already has a green full set'
		});
		for (const reuse of ['', 'false']) {
			const given = needs('main', 'skipped', 'skipped', { reuse });
			expect(verdict(main, given).ok).toBe(false);
		}
	});

	it('red when the plan said costly but the jobs were skipped', () => {
		const given = needs('main', 'skipped', 'skipped', { reuse: 'true', costly: 'true' });
		expect(verdict(push('refs/heads/main'), given)).toEqual({
			ok: false,
			message: 'the costly jobs must succeed on this commit: image is skipped, e2e is skipped'
		});
	});

	it('red on malformed needs', () => {
		expect(verdict(pr(), 'oops')).toEqual({
			ok: false,
			message: 'the plan job is missing, so the full set is unproven'
		});
		expect(verdict(pr(), { plan: { result: 'success' } })).toEqual({
			ok: false,
			message: 'the plan says nothing, but this run is every-push'
		});
	});
});

describe('contextFromEnv', () => {
	const env = {
		EVENT: 'pull_request',
		REF: 'refs/pull/7/merge',
		REPOSITORY: REPO,
		HEAD_REF: RELEASE,
		HEAD_REPOSITORY: REPO,
		RUN_ATTEMPT: '2',
		FULL_AT_TURN: 'true'
	};

	it('reads the context the workflow hands over', () => {
		expect(contextFromEnv(env)).toEqual({
			event: 'pull_request',
			ref: 'refs/pull/7/merge',
			repository: REPO,
			headRef: RELEASE,
			headRepository: REPO,
			runAttempt: 2,
			fullAtTurn: 'true'
		});
	});

	it('reads missing values as empty and an unreadable attempt as the first', () => {
		expect(contextFromEnv({})).toEqual({
			event: '',
			ref: '',
			repository: '',
			headRef: '',
			headRepository: '',
			runAttempt: 1,
			fullAtTurn: ''
		});
		for (const RUN_ATTEMPT of ['', 'x', '0', '-3', '1.5']) {
			expect(contextFromEnv({ ...env, RUN_ATTEMPT }).runAttempt).toBe(1);
		}
		expect(contextFromEnv({ ...env, RUN_ATTEMPT: '10' }).runAttempt).toBe(10);
	});
});
