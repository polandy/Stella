import { describe, expect, it } from 'bun:test';
import { reuseVerdict } from './ci-reuse';

const REPO = 'acme/app';
const SHA = 'a'.repeat(40);
const HEAD = 'b'.repeat(40);
const PARENT = 'd'.repeat(40);
const TRAIN = 'e'.repeat(40);

const PULLS = `repos/${REPO}/commits/${SHA}/pulls?per_page=100`;
const COMMIT = `repos/${REPO}/git/commits/${SHA}`;
const HEAD_COMMIT = `repos/${REPO}/git/commits/${HEAD}`;
const COMPARE = `repos/${REPO}/compare/${PARENT}...${HEAD}?per_page=1`;
const RUNS = `repos/${REPO}/actions/workflows/ci.yml/runs?head_sha=${HEAD}&per_page=100`;
const TRAIN_REF = `repos/${REPO}/git/ref/heads/fanin/train`;
const TRAIN_COMMIT = `repos/${REPO}/git/commits/${TRAIN}`;
const TRAIN_RUNS = `repos/${REPO}/actions/workflows/ci.yml/runs?head_sha=${TRAIN}&event=push&per_page=100`;
const jobsOf = (id: number) => `repos/${REPO}/actions/runs/${id}/jobs?filter=latest&per_page=100`;

const pull = (change: object = {}) => ({
	merged_at: '2026-12-22T10:00:00Z',
	merge_commit_sha: SHA,
	base: { ref: 'main' },
	head: { sha: HEAD },
	...change
});

const run = (id: number, change: object = {}) => ({
	id,
	status: 'completed',
	conclusion: 'success',
	head_sha: HEAD,
	head_branch: 'feat/x',
	event: 'pull_request',
	...change
});
const trainRun = (id: number, change: object = {}) =>
	run(id, { head_sha: TRAIN, head_branch: 'fanin/train', event: 'push', ...change });

const job = (name: string, conclusion: string | null = 'success') => ({ name, conclusion });
const jobs = (...list: object[]) => ({ total_count: list.length, jobs: list });
const GREEN_JOBS = jobs(job('plan'), job('verify'), job('image'), job('e2e (1)'), job('full set'));
const DEFERRED_JOBS = jobs(
	job('plan'),
	job('verify'),
	job('image', 'skipped'),
	job('e2e', 'skipped'),
	job('full set (deferred to the merge turn)')
);

const ANSWERS: Record<string, unknown> = {
	[PULLS]: [pull()],
	[COMMIT]: { tree: { sha: 'tree1' }, parents: [{ sha: PARENT }] },
	[COMPARE]: { behind_by: 0 },
	[HEAD_COMMIT]: { tree: { sha: 'tree1' } },
	[RUNS]: { workflow_runs: [run(7)] },
	[jobsOf(7)]: GREEN_JOBS,
	[TRAIN_REF]: { object: { sha: TRAIN } },
	[TRAIN_COMMIT]: { tree: { sha: 'tree9' } },
	[TRAIN_RUNS]: { workflow_runs: [trainRun(11)] },
	[jobsOf(11)]: GREEN_JOBS
};

async function verdict(change: Record<string, unknown> = {}, sha = SHA) {
	const answers = { ...ANSWERS, ...change };
	return reuseVerdict(REPO, sha, async (path) => {
		if (!(path in answers)) throw new Error(`unexpected path ${path}`);
		const answer = answers[path];
		if (answer instanceof Error) throw answer;
		return answer;
	});
}

const TRAIN_DIFFERS = `tree differs from fanin/train ${TRAIN}`;
const full = (pullReason: string, trainReason = TRAIN_DIFFERS) => ({
	reuse: false,
	reason: `pull request: ${pullReason}; fanin/train: ${trainReason}`
});
const reused = (id: number) => ({
	reuse: true,
	reason: `same tree as pull request head ${HEAD}, whose ci.yml run ${id} has a green full set`
});
const reusedTrain = (id: number) => ({
	reuse: true,
	reason: `same tree as fanin/train ${TRAIN}, whose ci.yml run ${id} has a green full set`
});
/** The pull request path fails, the train commit carries the pushed tree. */
const TRAIN_SAME = { [PULLS]: [], [TRAIN_COMMIT]: { tree: { sha: 'tree1' } } };
const NO_PULL = '0 pull requests merged into main as ' + SHA + ', not exactly one';

describe('reuseVerdict: the pull request head', () => {
	it('same tree and a green full set: reuse', async () => {
		expect(await verdict()).toEqual(reused(7));
	});

	it('same tree and a red run: full', async () => {
		const runs = { workflow_runs: [run(7, { conclusion: 'failure' })] };
		expect(await verdict({ [RUNS]: runs })).toEqual(
			full('ci.yml run 7 is completed/failure, its full set success')
		);
	});

	it('same tree and a pending run: full', async () => {
		const runs = { workflow_runs: [run(7, { status: 'in_progress', conclusion: null })] };
		const pending = jobs(job('plan'), job('verify'), job('e2e (1)', null), job('full set', null));
		expect(await verdict({ [RUNS]: runs, [jobsOf(7)]: pending })).toEqual(
			full('ci.yml run 7 is in_progress/null, its full set null')
		);
	});

	const newer = (change: object, list: object) => ({
		[RUNS]: { workflow_runs: [run(7), run(9, change)] },
		[jobsOf(9)]: list
	});

	it('a newer run in progress with a failed shard and no full set yet: full', async () => {
		const answer = jobs(job('plan'), job('verify'), job('e2e (1)', 'failure'));
		const change = { status: 'in_progress', conclusion: null };
		expect(await verdict(newer(change, answer))).toEqual(
			full('ci.yml run 9 is in_progress/null without a full set job')
		);
	});

	it('a newer run cancelled before the plan: full', async () => {
		const answer = jobs(
			job('plan', 'cancelled'),
			job('verify', 'cancelled'),
			job('full set (cancelled before the plan)', 'failure')
		);
		expect(await verdict(newer({ conclusion: 'cancelled' }, answer))).toEqual(
			full('ci.yml run 9 is completed/cancelled without a full set job')
		);
	});

	it('a newer deferred run with a red verify: full', async () => {
		const answer = jobs(
			job('plan'),
			job('verify', 'failure'),
			job('image', 'skipped'),
			job('full set (deferred to the merge turn)')
		);
		expect(await verdict(newer({ conclusion: 'failure' }, answer))).toEqual(
			full('ci.yml run 9 is completed/failure without a full set job')
		);
	});

	it('a newer green run that is neither deferred nor has a full set: full', async () => {
		const answer = jobs(job('plan'), job('verify'), job('image'), job('e2e (1)'));
		expect(await verdict(newer({}, answer))).toEqual(
			full('ci.yml run 9 is completed/success without a full set job')
		);
	});

	it('a red full set: full', async () => {
		const answer = jobs(job('verify'), job('full set', 'failure'));
		expect(await verdict({ [jobsOf(7)]: answer })).toEqual(
			full('ci.yml run 7 is completed/success, its full set failure')
		);
	});

	it('a skipped full set: full', async () => {
		const answer = jobs(job('verify'), job('image', 'skipped'), job('full set', 'skipped'));
		expect(await verdict({ [jobsOf(7)]: answer })).toEqual(
			full('ci.yml run 7 is completed/success, its full set skipped')
		);
	});

	it('a green run without a full set job: full', async () => {
		const answer = jobs(job('verify'), job('image'), job('e2e (1)'));
		expect(await verdict({ [jobsOf(7)]: answer })).toEqual(
			full('ci.yml run 7 is completed/success without a full set job')
		);
	});

	it('a green deferred run does not count as the full set: full', async () => {
		expect(await verdict({ [jobsOf(7)]: DEFERRED_JOBS })).toEqual(
			full(`no ci.yml run on ${HEAD} has a full set job`)
		);
	});

	it('a newer deferred run leaves the full set of the fanin/full run in charge: reuse', async () => {
		const runs = {
			workflow_runs: [run(9), run(8, { event: 'push', head_branch: 'fanin/full' })]
		};
		const answers = { [RUNS]: runs, [jobsOf(9)]: DEFERRED_JOBS, [jobsOf(8)]: GREEN_JOBS };
		expect(await verdict(answers)).toEqual(reused(8));
	});

	it('a full set from a push to fanin/train on the head counts: reuse', async () => {
		const runs = { workflow_runs: [run(8, { event: 'push', head_branch: 'fanin/train' })] };
		expect(await verdict({ [RUNS]: runs, [jobsOf(8)]: GREEN_JOBS })).toEqual(reused(8));
	});

	it('the newest run with a full set decides, not an older green one', async () => {
		const runs = { workflow_runs: [run(7), run(9)] };
		const red = jobs(job('full set', 'failure'));
		expect(await verdict({ [RUNS]: runs, [jobsOf(9)]: red })).toEqual(
			full('ci.yml run 9 is completed/success, its full set failure')
		);
		const green = { [RUNS]: { workflow_runs: [run(7, { conclusion: 'failure' }), run(9)] } };
		expect(await verdict({ ...green, [jobsOf(9)]: GREEN_JOBS })).toEqual(reused(9));
	});

	it('runs of other events, branches or commits do not count: full', async () => {
		const others = [
			run(7, { head_sha: SHA }),
			run(8, { event: 'push', head_branch: 'main' }),
			run(9, { event: 'push', head_branch: 'feat/x' }),
			run(10, { event: 'workflow_dispatch' })
		];
		expect(await verdict({ [RUNS]: { workflow_runs: others } })).toEqual(
			full(`no ci.yml run on ${HEAD} has a full set job`)
		);
	});

	it('different tree: full', async () => {
		expect(await verdict({ [HEAD_COMMIT]: { tree: { sha: 'tree2' } } })).toEqual(
			full(`tree differs from the pull request head ${HEAD}`)
		);
	});

	it('the head lacked a commit of main before the merge: full', async () => {
		expect(await verdict({ [COMPARE]: { behind_by: 2 } })).toEqual(
			full(`head ${HEAD} was 2 commits behind main at the merge`)
		);
	});

	const notOne = (count: number) =>
		full(`${count} pull requests merged into main as ${SHA}, not exactly one`);

	it('no pull request: full', async () => {
		expect(await verdict({ [PULLS]: [] })).toEqual(notOne(0));
		expect(await verdict({ [PULLS]: [pull({ merged_at: null })] })).toEqual(notOne(0));
	});

	it('two merged pull requests: full', async () => {
		expect(await verdict({ [PULLS]: [pull(), pull()] })).toEqual(notOne(2));
	});

	it('the pull request was merged as another commit: full', async () => {
		const pulls = [pull({ merge_commit_sha: 'c'.repeat(40) })];
		expect(await verdict({ [PULLS]: pulls })).toEqual(notOne(0));
	});

	it('the pull request went into another branch: full', async () => {
		const pulls = [pull({ base: { ref: 'release' } })];
		expect(await verdict({ [PULLS]: pulls })).toEqual(notOne(0));
	});

	it('no ci run on the head: full', async () => {
		expect(await verdict({ [RUNS]: { workflow_runs: [] } })).toEqual(
			full(`no ci.yml run on ${HEAD} has a full set job`)
		);
	});

	it('more jobs than one page: full', async () => {
		const answer = { total_count: 101, jobs: [job('full set')] };
		expect(await verdict({ [jobsOf(7)]: answer })).toEqual(full('run 7 lists 1 of 101 jobs'));
	});

	it('a run without jobs: full', async () => {
		expect(await verdict({ [jobsOf(7)]: jobs() })).toEqual(full('run 7 lists 0 of 0 jobs'));
	});
});

describe('reuseVerdict: the commit on fanin/train', () => {
	it('same tree and a green full set: reuse', async () => {
		expect(await verdict(TRAIN_SAME)).toEqual(reusedTrain(11));
	});

	it('the pull request path is tried first', async () => {
		expect(await verdict({ [TRAIN_COMMIT]: { tree: { sha: 'tree1' } } })).toEqual(reused(7));
	});

	it('a red full set on the train commit: full', async () => {
		const answer = jobs(job('verify'), job('full set', 'failure'));
		expect(await verdict({ ...TRAIN_SAME, [jobsOf(11)]: answer })).toEqual(
			full(NO_PULL, 'ci.yml run 11 is completed/success, its full set failure')
		);
	});

	it('a pending train run: full', async () => {
		const runs = { workflow_runs: [trainRun(11, { status: 'queued', conclusion: null })] };
		expect(await verdict({ ...TRAIN_SAME, [TRAIN_RUNS]: runs })).toEqual(
			full(NO_PULL, 'ci.yml run 11 is queued/null, its full set success')
		);
	});

	it('only a push run on fanin/train counts for the train commit: full', async () => {
		const runs = {
			workflow_runs: [
				trainRun(11, { head_branch: 'fanin/full' }),
				trainRun(12, { event: 'pull_request' }),
				trainRun(13, { head_sha: HEAD })
			]
		};
		expect(await verdict({ ...TRAIN_SAME, [TRAIN_RUNS]: runs })).toEqual(
			full(NO_PULL, `no ci.yml run on ${TRAIN} has a full set job`)
		);
	});

	it('a different tree on fanin/train: full', async () => {
		expect(await verdict({ [PULLS]: [] })).toEqual(full(NO_PULL));
	});

	it('no fanin/train ref: full', async () => {
		const error = new Error('gh: Not Found (HTTP 404)');
		expect(await verdict({ ...TRAIN_SAME, [TRAIN_REF]: error })).toEqual(
			full(NO_PULL, 'gh: Not Found (HTTP 404)')
		);
	});
});

describe('reuseVerdict: unreadable answers', () => {
	for (const [call, path] of [
		['pulls', PULLS],
		['head commit', HEAD_COMMIT],
		['compare', COMPARE],
		['runs', RUNS],
		['jobs', jobsOf(7)]
	] as const) {
		it(`API error on the pull request path: full (${call})`, async () => {
			const error = new Error(`gh: HTTP 502\non ${call}`);
			expect(await verdict({ [path]: error })).toEqual(full(`gh: HTTP 502 on ${call}`));
		});
	}

	for (const [call, path] of [
		['train ref', TRAIN_REF],
		['train commit', TRAIN_COMMIT],
		['train runs', TRAIN_RUNS],
		['train jobs', jobsOf(11)]
	] as const) {
		it(`API error on the train path: full (${call})`, async () => {
			const error = new Error(`gh: HTTP 502\non ${call}`);
			expect(await verdict({ ...TRAIN_SAME, [path]: error })).toEqual(
				full(NO_PULL, `gh: HTTP 502 on ${call}`)
			);
		});
	}

	it('API error on the pushed commit: full', async () => {
		const error = new Error('gh: HTTP 502\non commit');
		expect(await verdict({ [COMMIT]: error })).toEqual({
			reuse: false,
			reason: 'gh: HTTP 502 on commit'
		});
	});

	it('malformed JSON: full', async () => {
		const result = await reuseVerdict(REPO, SHA, async () => JSON.parse('<html>'));
		expect(result.reuse).toBe(false);
		expect(result.reason).toContain('JSON Parse error');
		expect(await verdict({ [PULLS]: 'oops' })).toEqual(full('answer is not a list'));
	});

	it('a field is missing: full', async () => {
		expect(await verdict({ [COMMIT]: {} })).toEqual({
			reuse: false,
			reason: 'answer lacks the field tree'
		});
		expect(await verdict({ [COMMIT]: { tree: { sha: 'tree1' }, parents: [] } })).toEqual(
			full('answer lacks the field sha')
		);
		expect(await verdict({ [COMPARE]: {} })).toEqual(full('answer lacks the field behind_by'));
		expect(await verdict({ [HEAD_COMMIT]: { tree: { sha: '' } } })).toEqual(
			full('field sha is not a non-empty string')
		);
		expect(await verdict({ [RUNS]: { workflow_runs: [{ id: 7 }] } })).toEqual(
			full('answer lacks the field event')
		);
		expect(await verdict({ [jobsOf(7)]: { jobs: [job('full set')] } })).toEqual(
			full('answer lacks the field total_count')
		);
		expect(await verdict({ ...TRAIN_SAME, [TRAIN_REF]: {} })).toEqual(
			full(NO_PULL, 'answer lacks the field object')
		);
	});

	it('no commit argument: full', async () => {
		expect(await verdict({}, '')).toEqual({
			reuse: false,
			reason: 'no repository or commit argument'
		});
		expect(await reuseVerdict('', SHA, async () => [])).toEqual({
			reuse: false,
			reason: 'no repository or commit argument'
		});
	});
});
