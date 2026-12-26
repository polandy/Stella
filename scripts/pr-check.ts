// Checks a PR's title, body, trailers, screenshots, decisions, test-first order and release text (docs/dev/08 §8.10); run by pr-check.sh, locally and in CI.

import {
	checkPr,
	LOG_ARGS,
	parseCommitLog,
	type CommitChange,
	type PrFacts
} from '../src/lib/pr-check';
import { checkWorkingTree, releaseTextProblem } from './whatsnew-check';
import { parseChangedLines, type ChangedDoc } from '../src/lib/pr-check-decisions';

const BASE = 'origin/main';

async function run(command: string[]): Promise<string | null> {
	const proc = Bun.spawn(command, { stdout: 'pipe', stderr: 'pipe' });
	const [out, code] = await Promise.all([new Response(proc.stdout).text(), proc.exited]);
	return code === 0 ? out : null;
}

interface GhPr {
	title: string;
	body: string;
	files: { path: string }[];
	commits: { messageHeadline: string; messageBody: string }[];
	comments: { body: string }[];
	baseRefName: string;
	headRefOid: string;
}

async function commitsIn(range: string): Promise<CommitChange[]> {
	const log = await run(['git', ...LOG_ARGS, range]);
	if (log === null) throw new Error(`pr-check: cannot read the commits of ${range}; fetch them`);
	return parseCommitLog(log);
}

async function trackedAt(ref: string): Promise<string[]> {
	const out = await run(['git', 'ls-tree', '-r', '--name-only', ref]);
	if (out === null) throw new Error(`pr-check: cannot list the files of ${ref}; fetch them`);
	return out.split('\n').filter(Boolean);
}

/** Paths the range changes, both sides of a rename. */
async function changedIn(range: string): Promise<string[]> {
	const out = await run(['git', 'diff', '--name-status', '-M', '-z', range]);
	if (out === null) throw new Error(`pr-check: cannot diff ${range}; fetch it`);
	const fields = out.split('\0').filter(Boolean);
	const paths: string[] = [];
	while (fields.length > 0) {
		const status = fields.shift() ?? '';
		const count = /^[RC]/.test(status) ? 2 : 1;
		paths.push(...fields.splice(0, count));
	}
	return paths;
}

/** The `docs/` files the range writes, as they read at `head`. */
async function docsIn(range: string, head: string): Promise<ChangedDoc[]> {
	const diff = await run([
		'git',
		'-c',
		'core.quotepath=false',
		'diff',
		'-U0',
		'-M',
		range,
		'--',
		'docs'
	]);
	if (diff === null) throw new Error(`pr-check: cannot diff ${range}; fetch it`);
	return Promise.all(
		[...parseChangedLines(diff)].map(async ([path, changed]) => {
			const text = await run(['git', 'show', `${head}:${path}`]);
			if (text === null) throw new Error(`pr-check: cannot read ${path} at ${head}; fetch it`);
			return { path, text, changed };
		})
	);
}

/** The facts and the ref the PR merges into. */
type Judged = PrFacts & { readonly base: string };

async function fromPullRequest(number: string | undefined): Promise<Judged | null> {
	const out = await run([
		'gh',
		'pr',
		'view',
		...(number ? [number] : []),
		'--json',
		'title,body,files,commits,comments,baseRefName,headRefOid'
	]);
	if (out === null) return null;
	const pr: GhPr = JSON.parse(out);
	const commits = await commitsIn(`origin/${pr.baseRefName}..${pr.headRefOid}`);
	return {
		base: `origin/${pr.baseRefName}`,
		title: pr.title,
		body: pr.body,
		commitMessages: pr.commits.map((c) => `${c.messageHeadline}\n\n${c.messageBody}`),
		files: [
			...new Set([
				...pr.files.map((f) => f.path),
				...(await changedIn(`origin/${pr.baseRefName}...${pr.headRefOid}`))
			])
		],
		comments: pr.comments.map((c) => c.body),
		commits,
		tracked: await trackedAt(pr.headRefOid),
		docs: await docsIn(`origin/${pr.baseRefName}...${pr.headRefOid}`, pr.headRefOid)
	};
}

// No PR yet: the first commit subject becomes the title, so judge that and the diff.
async function fromBranch(): Promise<Judged> {
	const log = await run(['git', 'log', '--reverse', '--format=%B%x00', `${BASE}..HEAD`]);
	const files = await run(['git', 'diff', '--name-only', `${BASE}...HEAD`]);
	if (log === null || files === null) throw new Error(`pr-check: cannot compare with ${BASE}`);
	const commitMessages = log
		.split('\0')
		.map((m) => m.trim())
		.filter(Boolean);
	if (commitMessages.length === 0) throw new Error(`pr-check: no commits ahead of ${BASE}`);
	return {
		base: BASE,
		title: commitMessages[0].split('\n')[0],
		body: null,
		commitMessages,
		files: files.split('\n').filter(Boolean),
		tracked: null,
		docs: null,
		comments: [],
		commits: await commitsIn(`${BASE}..HEAD`)
	};
}

const number = process.argv[2];
const facts = (await fromPullRequest(number)) ?? (number ? null : await fromBranch());
if (facts === null) throw new Error(`pr-check: cannot read PR ${number}`);

const newsProblem = releaseTextProblem(facts);
const problems = [
	...checkPr(facts),
	...(newsProblem === null ? [] : [newsProblem]),
	...(await checkWorkingTree(facts.base))
];
for (const problem of problems) console.error(`pr-check: ${problem}`);
if (problems.length > 0) process.exit(1);
console.log(`pr-check: ok (${facts.body === null ? 'branch only, no PR yet' : 'PR'})`);
