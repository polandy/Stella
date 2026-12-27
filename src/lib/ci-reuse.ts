/** Answers one GitHub API path, or throws. */
export type Read = (path: string) => Promise<unknown>;

export interface Verdict {
	readonly reuse: boolean;
	readonly reason: string;
}

const WORKFLOW = 'ci.yml';
const BASE_BRANCH = 'main';
const TRAIN_BRANCH = 'fanin/train';
const FULL_BRANCH = 'fanin/full';
/** The summary job whose success proves the costly jobs on that commit. */
const FULL_SET_JOB = 'full set';
/** The summary of a green deferred run, the only run without `full set` that is passed over. */
const DEFERRED_JOB = 'full set (deferred to the merge turn)';

export function field(value: unknown, key: string): unknown {
	const record: Record<string, unknown> = typeof value === 'object' && value ? { ...value } : {};
	if (!(key in record)) throw new Error(`answer lacks the field ${key}`);
	return record[key];
}

export function text(value: unknown, key: string): string {
	const found = field(value, key);
	if (typeof found !== 'string' || found === '') {
		throw new Error(`field ${key} is not a non-empty string`);
	}
	return found;
}

export function textOrNull(value: unknown, key: string): string | null {
	return field(value, key) === null ? null : text(value, key);
}

export function count(value: unknown, key: string): number {
	const found = field(value, key);
	if (typeof found !== 'number') throw new Error(`field ${key} is not a number`);
	return found;
}

export function list(value: unknown): unknown[] {
	if (!Array.isArray(value)) throw new Error('answer is not a list');
	return value;
}

type Accept = (run: unknown) => boolean;

function message(error: unknown): string {
	const text = error instanceof Error ? error.message : String(error);
	return text.replace(/\s+/g, ' ').trim();
}

/** The run whose green full set proves `commit`, or why there is none: the newest run decides, a green deferred one is passed over. */
async function fullSetOf(
	api: string,
	commit: string,
	query: string,
	accept: Accept,
	read: Read
): Promise<{ readonly id: number } | { readonly missing: string }> {
	const runs = list(
		field(
			await read(
				`${api}/actions/workflows/${WORKFLOW}/runs?head_sha=${commit}${query}&per_page=100`
			),
			'workflow_runs'
		)
	).filter((run) => accept(run) && text(run, 'head_sha') === commit);
	for (const run of runs.toSorted((a, b) => count(b, 'id') - count(a, 'id'))) {
		const id = count(run, 'id');
		const answer = await read(`${api}/actions/runs/${id}/jobs?filter=latest&per_page=100`);
		const total = count(answer, 'total_count');
		const jobs = list(field(answer, 'jobs'));
		if (total === 0 || jobs.length !== total) {
			return { missing: `run ${id} lists ${jobs.length} of ${total} jobs` };
		}
		const fullSet = jobs.find((job) => text(job, 'name') === FULL_SET_JOB);
		const status = text(run, 'status');
		const conclusion = textOrNull(run, 'conclusion');
		const green = status === 'completed' && conclusion === 'success';
		if (fullSet === undefined) {
			if (green && jobs.some((job) => text(job, 'name') === DEFERRED_JOB)) continue;
			return {
				missing: `${WORKFLOW} run ${id} is ${status}/${conclusion} without a ${FULL_SET_JOB} job`
			};
		}
		const result = textOrNull(fullSet, 'conclusion');
		if (green && result === 'success') return { id };
		return {
			missing: `${WORKFLOW} run ${id} is ${status}/${conclusion}, its ${FULL_SET_JOB} ${result}`
		};
	}
	return { missing: `no ${WORKFLOW} run on ${commit} has a ${FULL_SET_JOB} job` };
}

/** The merged pull request's head: its own run, or a merge-turn push of it. */
async function fromPullRequest(
	api: string,
	sha: string,
	pushed: unknown,
	read: Read
): Promise<Verdict> {
	const full = (reason: string): Verdict => ({ reuse: false, reason });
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
	if (tree(pushed) !== tree(await read(`${api}/git/commits/${head}`))) {
		return full(`tree differs from the pull request head ${head}`);
	}
	// The run tested the head merged with main, which is the head's tree only if it held all of main.
	const parent = text(list(field(pushed, 'parents'))[0], 'sha');
	const behind = count(await read(`${api}/compare/${parent}...${head}?per_page=1`), 'behind_by');
	if (behind !== 0) return full(`head ${head} was ${behind} commits behind main at the merge`);
	const accept: Accept = (run) => {
		const event = text(run, 'event');
		if (event === 'pull_request') return true;
		const branch = textOrNull(run, 'head_branch');
		return event === 'push' && (branch === FULL_BRANCH || branch === TRAIN_BRANCH);
	};
	const found = await fullSetOf(api, head, '', accept, read);
	if ('missing' in found) return full(found.missing);
	return {
		reuse: true,
		reason: `same tree as pull request head ${head}, whose ${WORKFLOW} run ${found.id} has a green ${FULL_SET_JOB}`
	};
}

/** The commit `fanin/train` points at: a push run tested exactly its tree. */
async function fromTrain(api: string, pushed: unknown, read: Read): Promise<Verdict> {
	const full = (reason: string): Verdict => ({ reuse: false, reason });
	const tree = (answer: unknown) => text(field(answer, 'tree'), 'sha');
	const train = text(field(await read(`${api}/git/ref/heads/${TRAIN_BRANCH}`), 'object'), 'sha');
	if (tree(pushed) !== tree(await read(`${api}/git/commits/${train}`))) {
		return full(`tree differs from ${TRAIN_BRANCH} ${train}`);
	}
	const accept: Accept = (run) =>
		text(run, 'event') === 'push' && textOrNull(run, 'head_branch') === TRAIN_BRANCH;
	const found = await fullSetOf(api, train, '&event=push', accept, read);
	if ('missing' in found) return full(found.missing);
	return {
		reuse: true,
		reason: `same tree as ${TRAIN_BRANCH} ${train}, whose ${WORKFLOW} run ${found.id} has a green ${FULL_SET_JOB}`
	};
}

async function settle(verdict: Promise<Verdict>): Promise<Verdict> {
	try {
		return await verdict;
	} catch (error) {
		return { reuse: false, reason: message(error) };
	}
}

async function decide(repo: string, sha: string, read: Read): Promise<Verdict> {
	const api = `repos/${repo}`;
	const pushed = await read(`${api}/git/commits/${sha}`);
	// An unreadable pushed commit fails both sources alike.
	text(field(pushed, 'tree'), 'sha');
	const pull = await settle(fromPullRequest(api, sha, pushed, read));
	if (pull.reuse) return pull;
	const train = await settle(fromTrain(api, pushed, read));
	if (train.reuse) return train;
	return { reuse: false, reason: `pull request: ${pull.reason}; ${TRAIN_BRANCH}: ${train.reason}` };
}

/** Whether a push of `sha` to main may skip what already passed on its pull request's head or on fanin/train. */
export async function reuseVerdict(repo: string, sha: string, read: Read): Promise<Verdict> {
	if (repo === '' || sha === '')
		return { reuse: false, reason: 'no repository or commit argument' };
	return settle(decide(repo, sha, read));
}
