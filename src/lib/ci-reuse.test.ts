import { describe, expect, it } from 'bun:test';
import { reuseVerdict } from './ci-reuse';

const REPO = 'acme/app';
const SHA = 'a'.repeat(40);
const HEAD = 'b'.repeat(40);
const PARENT = 'd'.repeat(40);

const PULLS = `repos/${REPO}/commits/${SHA}/pulls?per_page=100`;
const COMMIT = `repos/${REPO}/git/commits/${SHA}`;
const HEAD_COMMIT = `repos/${REPO}/git/commits/${HEAD}`;
const COMPARE = `repos/${REPO}/compare/${PARENT}...${HEAD}?per_page=1`;
const RUNS = `repos/${REPO}/actions/workflows/ci.yml/runs?head_sha=${HEAD}&event=pull_request&per_page=100`;
const jobsOf = (id: number) => `repos/${REPO}/actions/runs/${id}/jobs?filter=latest&per_page=100`;

const pull = (change: object = {}) => ({
	merged_at: '2026-12-22T10:00:00Z',
	merge_commit_sha: SHA,
	base: { ref: 'main' },
	head: { sha: HEAD },
	...change
});

const run = (id: number, conclusion: string | null = 'success', status = 'completed') => ({
	id,
	status,
	conclusion,
	head_sha: HEAD,
	event: 'pull_request'
});

const job = (name: string, conclusion: string | null = 'success') => ({ name, conclusion });
const jobs = (...list: object[]) => ({ total_count: list.length, jobs: list });
const GREEN_JOBS = jobs(job('verify'), job('image'), job('e2e (1)'));

const ANSWERS: Record<string, unknown> = {
	[PULLS]: [pull()],
	[COMMIT]: { tree: { sha: 'tree1' }, parents: [{ sha: PARENT }] },
	[COMPARE]: { behind_by: 0 },
	[HEAD_COMMIT]: { tree: { sha: 'tree1' } },
	[RUNS]: { workflow_runs: [run(7)] },
	[jobsOf(7)]: GREEN_JOBS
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

const full = (reason: string) => ({ reuse: false, reason });
const reused = (id: number) => ({
	reuse: true,
	reason: `same tree as head ${HEAD}, whose newest ci.yml run ${id} is green`
});

describe('reuseVerdict', () => {
	it('same tree and a green run: reuse', async () => {
		expect(await verdict()).toEqual(reused(7));
	});

	it('same tree and a red run: full', async () => {
		expect(await verdict({ [RUNS]: { workflow_runs: [run(7, 'failure')] } })).toEqual(
			full('newest ci.yml run 7 is completed/failure')
		);
	});

	it('same tree and a pending run: full', async () => {
		expect(await verdict({ [RUNS]: { workflow_runs: [run(7, null, 'in_progress')] } })).toEqual(
			full('newest ci.yml run 7 is in_progress/null')
		);
	});

	it('the newest run is red, an older one green: full', async () => {
		const runs = { workflow_runs: [run(7), run(9, 'failure')] };
		expect(await verdict({ [RUNS]: runs })).toEqual(
			full('newest ci.yml run 9 is completed/failure')
		);
	});

	it('the newest run is green, an older one red: reuse', async () => {
		const runs = { workflow_runs: [run(7, 'failure'), run(9)] };
		expect(await verdict({ [RUNS]: runs, [jobsOf(9)]: GREEN_JOBS })).toEqual(reused(9));
	});

	it('a green run with a skipped job: full', async () => {
		const answer = jobs(job('verify'), job('image', 'skipped'));
		expect(await verdict({ [jobsOf(7)]: answer })).toEqual(full('job image of run 7 is skipped'));
	});

	it('the skipped reuse job of a pull request run does not count: reuse', async () => {
		const answer = jobs(job('reuse', 'skipped'), job('verify'));
		expect(await verdict({ [jobsOf(7)]: answer })).toEqual(reused(7));
	});

	it('a failed reuse job: full', async () => {
		const answer = jobs(job('reuse', 'failure'), job('verify'));
		expect(await verdict({ [jobsOf(7)]: answer })).toEqual(full('job reuse of run 7 is failure'));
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
		const none = full(`no ci.yml pull_request run on head ${HEAD}`);
		expect(await verdict({ [RUNS]: { workflow_runs: [] } })).toEqual(none);
		const others = [
			{ ...run(7), head_sha: SHA },
			{ ...run(8), event: 'push' }
		];
		expect(await verdict({ [RUNS]: { workflow_runs: others } })).toEqual(none);
	});

	it('more jobs than one page: full', async () => {
		const answer = { total_count: 101, jobs: [job('verify')] };
		expect(await verdict({ [jobsOf(7)]: answer })).toEqual(full('run 7 lists 1 of 101 jobs'));
	});

	it('a run without jobs: full', async () => {
		expect(await verdict({ [jobsOf(7)]: jobs() })).toEqual(full('run 7 lists 0 of 0 jobs'));
	});

	for (const [call, path] of [
		['pulls', PULLS],
		['commit', COMMIT],
		['head commit', HEAD_COMMIT],
		['compare', COMPARE],
		['runs', RUNS],
		['jobs', jobsOf(7)]
	] as const) {
		it(`API error: full (${call})`, async () => {
			const error = new Error(`gh: HTTP 502\non ${call}`);
			expect(await verdict({ [path]: error })).toEqual(full(`gh: HTTP 502 on ${call}`));
		});
	}

	it('malformed JSON: full', async () => {
		const result = await reuseVerdict(REPO, SHA, async () => JSON.parse('<html>'));
		expect(result.reuse).toBe(false);
		expect(result.reason).toContain('JSON Parse error');
		expect(await verdict({ [PULLS]: 'oops' })).toEqual(full('answer is not a list'));
	});

	it('a field is missing: full', async () => {
		expect(await verdict({ [COMMIT]: {} })).toEqual(full('answer lacks the field tree'));
		expect(await verdict({ [COMMIT]: { tree: { sha: 'tree1' }, parents: [] } })).toEqual(
			full('answer lacks the field sha')
		);
		expect(await verdict({ [COMPARE]: {} })).toEqual(full('answer lacks the field behind_by'));
		expect(await verdict({ [HEAD_COMMIT]: { tree: { sha: '' } } })).toEqual(
			full('field sha is not a non-empty string')
		);
		expect(await verdict({ [RUNS]: { workflow_runs: [{ id: 7 }] } })).toEqual(
			full('answer lacks the field head_sha')
		);
		expect(await verdict({ [jobsOf(7)]: { jobs: [job('verify')] } })).toEqual(
			full('answer lacks the field total_count')
		);
	});

	it('no commit argument: full', async () => {
		expect(await verdict({}, '')).toEqual(full('no repository or commit argument'));
		expect(await reuseVerdict('', SHA, async () => [])).toEqual(
			full('no repository or commit argument')
		);
	});
});
