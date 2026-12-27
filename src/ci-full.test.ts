import { describe, expect, it } from 'bun:test';
import {
	ciPlan,
	contextFromEnv,
	costlyRuns,
	fullSetVerdict,
	quickProof,
	type CiContext,
	type QuickProof
} from '../scripts/ci-full';

const REPO = 'acme/app';
const RUN_ID = '4242';
const RELEASE = 'release-please--branches--main--components--stella';
const RELEASE_BOT = 'polandy-release[bot]';

const pr = (change: Partial<CiContext> = {}): CiContext => ({
	event: 'pull_request',
	ref: 'refs/pull/7/merge',
	repository: REPO,
	headRef: 'feat/x',
	headRepository: REPO,
	prAuthor: 'polandy',
	runAttempt: 1,
	fullAtTurn: '',
	...change
});
const release = (change: Partial<CiContext> = {}) =>
	pr({ headRef: RELEASE, prAuthor: RELEASE_BOT, ...change });

const push = (ref: string, change: Partial<CiContext> = {}): CiContext => ({
	event: 'push',
	ref,
	repository: REPO,
	headRef: '',
	headRepository: '',
	prAuthor: '',
	runAttempt: 1,
	fullAtTurn: '',
	...change
});

const UNKNOWN_VALUES = ['', 'false', 'TRUE', 'Release', 'yes', ' true', 'release ', '1'];

describe('ciPlan', () => {
	it('an unset or unknown switch runs every pull request fully, a release one too', () => {
		for (const fullAtTurn of UNKNOWN_VALUES) {
			expect(ciPlan(pr({ fullAtTurn }))).toBe('every-push');
			expect(ciPlan(release({ fullAtTurn }))).toBe('every-push');
		}
	});

	it('release: only a release pull request runs light, everything else fully', () => {
		expect(ciPlan(release({ fullAtTurn: 'release' }))).toBe('release-first');
		expect(ciPlan(release({ fullAtTurn: 'release', runAttempt: 2 }))).toBe('release-full');
		expect(ciPlan(release({ fullAtTurn: 'release', runAttempt: 3 }))).toBe('release-full');
		expect(ciPlan(pr({ fullAtTurn: 'release' }))).toBe('every-push');
	});

	it('true: an ordinary pull request defers, a release pull request runs light', () => {
		expect(ciPlan(pr({ fullAtTurn: 'true' }))).toBe('deferred');
		expect(ciPlan(release({ fullAtTurn: 'true' }))).toBe('release-first');
		expect(ciPlan(release({ fullAtTurn: 'true', runAttempt: 2 }))).toBe('release-full');
	});

	it('a fork runs everything even if it somehow saw the switch', () => {
		for (const fullAtTurn of ['true', 'release']) {
			expect(ciPlan(pr({ fullAtTurn, headRepository: 'mallory/app' }))).toBe('every-push');
			expect(ciPlan(release({ fullAtTurn, headRepository: 'mallory/app' }))).toBe('every-push');
		}
	});

	it('a release pull request needs the exact branch and the release app as author', () => {
		for (const prAuthor of [
			'polandy',
			'dependabot[bot]',
			'github-actions[bot]',
			'',
			'polandy-release'
		]) {
			expect(ciPlan(release({ fullAtTurn: 'release', prAuthor }))).toBe('every-push');
		}
		for (const headRef of [
			'release-please--branches--main',
			'release-please--branches--main--components--stellax',
			'release-please--branches--main--components--stella/x',
			'xrelease-please--branches--main--components--stella',
			'release-please-main'
		]) {
			expect(ciPlan(release({ fullAtTurn: 'release', headRef }))).toBe('every-push');
		}
	});

	it('a Dependabot pull request is an ordinary one', () => {
		const dependabot = { prAuthor: 'dependabot[bot]', headRef: 'dependabot/npm_and_yarn/x-1.2.3' };
		expect(ciPlan(pr({ ...dependabot, fullAtTurn: 'release' }))).toBe('every-push');
		expect(ciPlan(pr({ ...dependabot, fullAtTurn: 'true' }))).toBe('deferred');
	});

	it('names the refs of a push, whatever the switch', () => {
		for (const fullAtTurn of ['', 'release', 'true']) {
			expect(ciPlan(push('refs/heads/main', { fullAtTurn }))).toBe('main');
			expect(ciPlan(push('refs/heads/fanin/full', { fullAtTurn }))).toBe('turn-full');
			expect(ciPlan(push('refs/heads/fanin/train', { fullAtTurn }))).toBe('turn-train');
		}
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
	planResult = 'success',
	verify = mode === 'turn-full' ? 'skipped' : 'success'
) => ({
	plan: job(planResult, {
		mode,
		costly: String(costlyRuns(mode as never, plan.reuse ?? '')),
		...plan
	}),
	verify: job(verify),
	image: job(image),
	e2e: job(e2e)
});

const PROVEN: QuickProof = { proven: true, reason: 'pull request run 5 has green quick jobs' };
const verdict = (context: CiContext, given: unknown, proof: QuickProof | null = null) =>
	fullSetVerdict(context, given, RUN_ID, proof);
const FULL = push('refs/heads/fanin/full');
const TRAIN = push('refs/heads/fanin/train');

describe('fullSetVerdict', () => {
	it('green when every costly and quick job succeeded', () => {
		expect(verdict(pr(), needs('every-push')).ok).toBe(true);
		expect(verdict(FULL, needs('turn-full'), PROVEN).ok).toBe(true);
		expect(verdict(TRAIN, needs('turn-train')).ok).toBe(true);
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

	it('red when verify did not succeed in a run that runs it', () => {
		for (const [context, mode] of [
			[pr(), 'every-push'],
			[TRAIN, 'turn-train'],
			[push('refs/heads/main'), 'main'],
			[release({ fullAtTurn: 'release', runAttempt: 2 }), 'release-full']
		] as const) {
			for (const result of ['skipped', 'failure', 'cancelled']) {
				const given = needs(mode, 'success', 'success', {}, 'success', result);
				expect(verdict(context, given)).toEqual({
					ok: false,
					message: `the quick jobs must succeed on this commit: verify is ${result}`
				});
			}
		}
	});

	it('fanin/full: green only when the pull request run of this commit proves the quick jobs', () => {
		expect(verdict(FULL, needs('turn-full'))).toEqual({
			ok: false,
			message: 'the quick jobs are unproven for this commit: not read'
		});
		const unproven = { proven: false, reason: 'pull request run 5 is in_progress' };
		expect(verdict(FULL, needs('turn-full'), unproven)).toEqual({
			ok: false,
			message: 'the quick jobs are unproven for this commit: pull request run 5 is in_progress'
		});
		expect(verdict(FULL, needs('turn-full'), PROVEN)).toEqual({
			ok: true,
			message: 'every costly job succeeded on this commit; pull request run 5 has green quick jobs'
		});
	});

	it('fanin/full: a proof does not excuse a skipped costly job', () => {
		expect(verdict(FULL, needs('turn-full', 'skipped', 'success'), PROVEN).ok).toBe(false);
	});

	it('a failed plan makes a full run: red unless every costly and quick job succeeded', () => {
		const failed = { mode: '', costly: '' };
		const given = needs('every-push', 'skipped', 'skipped', failed, 'failure');
		expect(verdict(pr(), given)).toEqual({
			ok: false,
			message:
				'the costly jobs must succeed on this commit (the plan job is failure, so this is a full run): image is skipped, e2e is skipped'
		});
		for (const context of [pr(), pr({ fullAtTurn: 'true' }), push('refs/heads/main')]) {
			expect(
				verdict(context, needs('every-push', 'success', 'success', failed, 'failure'))
			).toEqual({
				ok: true,
				message: 'every costly job succeeded on this commit'
			});
			const redVerify = needs('every-push', 'success', 'success', failed, 'failure', 'failure');
			expect(verdict(context, redVerify).ok).toBe(false);
		}
		const onFull = needs('turn-full', 'success', 'success', failed, 'timed_out');
		expect(verdict(FULL, onFull).ok).toBe(false);
		expect(verdict(FULL, onFull, PROVEN).ok).toBe(true);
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
		const context = release({ fullAtTurn: 'release' });
		expect(verdict(context, needs('release-first', 'skipped', 'skipped'))).toEqual({
			ok: false,
			message: `release pull request, first attempt: only the quick jobs ran; start the full run with: gh run rerun ${RUN_ID}`
		});
	});

	it('re-running only the failed full set of a release pull request asks for the whole run', () => {
		const context = release({ fullAtTurn: 'release', runAttempt: 2 });
		expect(verdict(context, needs('release-first', 'skipped', 'skipped'))).toEqual({
			ok: false,
			message: `only the failed jobs were re-run; start the full run with: gh run rerun ${RUN_ID}`
		});
	});

	it('the second attempt of a release pull request needs every costly job', () => {
		const context = release({ fullAtTurn: 'release', runAttempt: 2 });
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
			message:
				'the costly jobs must succeed on this commit (the plan job is missing, so this is a full run): image is missing, e2e is missing'
		});
		expect(verdict(pr(), { plan: { result: 'success' } })).toEqual({
			ok: false,
			message: 'the plan says nothing, but this run is every-push'
		});
	});
});

const SHA = 'a'.repeat(40);
const RUNS = `repos/${REPO}/actions/workflows/ci.yml/runs?head_sha=${SHA}&event=pull_request&per_page=100`;
const jobsOf = (id: number) => `repos/${REPO}/actions/runs/${id}/jobs?filter=latest&per_page=100`;
const run = (id: number, change: object = {}) => ({
	id,
	status: 'completed',
	conclusion: 'success',
	head_sha: SHA,
	event: 'pull_request',
	...change
});
const ciJob = (name: string, conclusion: string | null = 'success') => ({ name, conclusion });
const ciJobs = (...list: object[]) => ({ total_count: list.length, jobs: list });
const QUICK_GREEN = ciJobs(
	ciJob('plan'),
	ciJob('verify'),
	ciJob('pr-check'),
	ciJob('image', 'skipped'),
	ciJob('full set (deferred to the merge turn)')
);

async function proof(change: Record<string, unknown> = {}) {
	const answers: Record<string, unknown> = {
		[RUNS]: { workflow_runs: [run(5)] },
		[jobsOf(5)]: QUICK_GREEN,
		...change
	};
	return quickProof(REPO, SHA, async (path) => {
		if (!(path in answers)) throw new Error(`unexpected path ${path}`);
		const answer = answers[path];
		if (answer instanceof Error) throw answer;
		return answer;
	});
}
const unproven = (reason: string) => ({ proven: false, reason });

describe('quickProof', () => {
	it('the newest pull request run of the commit, complete with green quick jobs: proven', async () => {
		expect(await proof()).toEqual({
			proven: true,
			reason: `pull request run 5 of ${SHA} has green quick jobs`
		});
	});

	it('a pending run: unproven', async () => {
		const runs = { workflow_runs: [run(5, { status: 'in_progress', conclusion: null })] };
		expect(await proof({ [RUNS]: runs })).toEqual(unproven('pull request run 5 is in_progress'));
	});

	it('a quick job that failed, was skipped, is pending or missing: unproven', async () => {
		for (const [answer, reason] of [
			[ciJobs(ciJob('verify', 'failure'), ciJob('pr-check')), 'verify is failure'],
			[ciJobs(ciJob('verify', 'skipped'), ciJob('pr-check')), 'verify is skipped'],
			[ciJobs(ciJob('verify'), ciJob('pr-check', null)), 'pr-check is null'],
			[ciJobs(ciJob('verify')), 'pr-check is missing'],
			[ciJobs(ciJob('verify'), ciJob('pr-check (not run here)')), 'pr-check is missing']
		] as const) {
			expect(await proof({ [jobsOf(5)]: answer })).toEqual(
				unproven(`pull request run 5: ${reason}`)
			);
		}
	});

	it('the newest run decides, not an older green one', async () => {
		const runs = { workflow_runs: [run(5), run(6)] };
		const red = ciJobs(ciJob('verify', 'failure'), ciJob('pr-check'));
		expect(await proof({ [RUNS]: runs, [jobsOf(6)]: red })).toEqual(
			unproven('pull request run 6: verify is failure')
		);
	});

	it('no pull request run of this commit: unproven', async () => {
		const others = [run(5, { head_sha: 'b'.repeat(40) }), run(6, { event: 'push' })];
		expect(await proof({ [RUNS]: { workflow_runs: others } })).toEqual(
			unproven(`no pull request run of ${SHA}`)
		);
	});

	it('more jobs than one page: unproven', async () => {
		const answer = { total_count: 101, jobs: [ciJob('verify'), ciJob('pr-check')] };
		expect(await proof({ [jobsOf(5)]: answer })).toEqual(unproven('run 5 lists 2 of 101 jobs'));
	});

	it('an API error or a malformed answer: unproven', async () => {
		expect(await proof({ [RUNS]: new Error('gh: HTTP 502\non runs') })).toEqual(
			unproven('gh: HTTP 502 on runs')
		);
		expect(await proof({ [jobsOf(5)]: { jobs: [] } })).toEqual(
			unproven('answer lacks the field total_count')
		);
		expect(await quickProof(REPO, '', async () => ({}))).toEqual(
			unproven('no repository or commit argument')
		);
	});
});

describe('contextFromEnv', () => {
	const env = {
		EVENT: 'pull_request',
		REF: 'refs/pull/7/merge',
		REPOSITORY: REPO,
		HEAD_REF: RELEASE,
		HEAD_REPOSITORY: REPO,
		PR_AUTHOR: RELEASE_BOT,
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
			prAuthor: RELEASE_BOT,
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
			prAuthor: '',
			runAttempt: 1,
			fullAtTurn: ''
		});
		for (const RUN_ATTEMPT of ['', 'x', '0', '-3', '1.5']) {
			expect(contextFromEnv({ ...env, RUN_ATTEMPT }).runAttempt).toBe(1);
		}
		expect(contextFromEnv({ ...env, RUN_ATTEMPT: '10' }).runAttempt).toBe(10);
	});
});
