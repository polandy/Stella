/** Answers one GitHub API path, or throws. */
export type Read = (path: string) => Promise<unknown>;

export interface Verdict {
	readonly reuse: boolean;
	readonly reason: string;
}

const WORKFLOW = 'ci.yml';
const BASE_BRANCH = 'main';
const EVENT = 'pull_request';
/** The push-only job of `ci`: every pull request run lists it as skipped, and it checks nothing. */
const PUSH_ONLY_JOB = 'reuse';

function field(value: unknown, key: string): unknown {
	const record: Record<string, unknown> = typeof value === 'object' && value ? { ...value } : {};
	if (!(key in record)) throw new Error(`answer lacks the field ${key}`);
	return record[key];
}

function text(value: unknown, key: string): string {
	const found = field(value, key);
	if (typeof found !== 'string' || found === '') {
		throw new Error(`field ${key} is not a non-empty string`);
	}
	return found;
}

function textOrNull(value: unknown, key: string): string | null {
	return field(value, key) === null ? null : text(value, key);
}

function count(value: unknown, key: string): number {
	const found = field(value, key);
	if (typeof found !== 'number') throw new Error(`field ${key} is not a number`);
	return found;
}

function list(value: unknown): unknown[] {
	if (!Array.isArray(value)) throw new Error('answer is not a list');
	return value;
}

async function decide(repo: string, sha: string, read: Read): Promise<Verdict> {
	const full = (reason: string): Verdict => ({ reuse: false, reason });
	const api = `repos/${repo}`;
	const commit = (id: string) => read(`${api}/git/commits/${id}`);
	const tree = (answer: unknown) => text(field(answer, 'tree'), 'sha');

	const merged = list(await read(`${api}/commits/${sha}/pulls?per_page=100`)).filter((pull) => {
		const mergedAt = textOrNull(pull, 'merged_at');
		const mergeCommit = textOrNull(pull, 'merge_commit_sha');
		const base = text(field(pull, 'base'), 'ref');
		return mergedAt !== null && mergeCommit === sha && base === BASE_BRANCH;
	});
	if (merged.length !== 1) {
		return full(
			`${merged.length} pull requests merged into ${BASE_BRANCH} as ${sha}, not exactly one`
		);
	}
	const head = text(field(merged[0], 'head'), 'sha');

	const pushed = await commit(sha);
	if (tree(pushed) !== tree(await commit(head))) {
		return full(`tree differs from the pull request head ${head}`);
	}
	// The run tested the head merged with main, which is the head's tree only if it held all of main.
	const parent = text(list(field(pushed, 'parents'))[0], 'sha');
	const behind = count(await read(`${api}/compare/${parent}...${head}?per_page=1`), 'behind_by');
	if (behind !== 0) return full(`head ${head} was ${behind} commits behind main at the merge`);

	const runs = list(
		field(
			await read(
				`${api}/actions/workflows/${WORKFLOW}/runs?head_sha=${head}&event=${EVENT}&per_page=100`
			),
			'workflow_runs'
		)
	).filter((run) => text(run, 'head_sha') === head && text(run, 'event') === EVENT);
	const [newest] = runs.toSorted((a, b) => count(b, 'id') - count(a, 'id'));
	if (newest === undefined) return full(`no ${WORKFLOW} ${EVENT} run on head ${head}`);
	const id = count(newest, 'id');
	const status = text(newest, 'status');
	const conclusion = textOrNull(newest, 'conclusion');
	if (status !== 'completed' || conclusion !== 'success') {
		return full(`newest ${WORKFLOW} run ${id} is ${status}/${conclusion}`);
	}

	const answer = await read(`${api}/actions/runs/${id}/jobs?filter=latest&per_page=100`);
	const total = count(answer, 'total_count');
	const jobs = list(field(answer, 'jobs'));
	if (total === 0 || jobs.length !== total) {
		return full(`run ${id} lists ${jobs.length} of ${total} jobs`);
	}
	for (const job of jobs) {
		const name = text(job, 'name');
		const result = textOrNull(job, 'conclusion');
		if (result === 'success' || (name === PUSH_ONLY_JOB && result === 'skipped')) continue;
		return full(`job ${name} of run ${id} is ${result}`);
	}
	return {
		reuse: true,
		reason: `same tree as head ${head}, whose newest ${WORKFLOW} run ${id} is green`
	};
}

/** Whether a push of `sha` to main may skip what already passed on its pull request's head. */
export async function reuseVerdict(repo: string, sha: string, read: Read): Promise<Verdict> {
	if (repo === '' || sha === '')
		return { reuse: false, reason: 'no repository or commit argument' };
	try {
		return await decide(repo, sha, read);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return { reuse: false, reason: message.replace(/\s+/g, ' ').trim() };
	}
}
