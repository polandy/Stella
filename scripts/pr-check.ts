// Checks a PR's title, body, trailers and screenshots (docs/dev/08 §8.10); run by pr-check.sh, locally and in CI.

import { checkPr, type PrFacts } from '../src/lib/pr-check';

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
}

async function fromPullRequest(number: string | undefined): Promise<PrFacts | null> {
	const out = await run([
		'gh',
		'pr',
		'view',
		...(number ? [number] : []),
		'--json',
		'title,body,files,commits,comments'
	]);
	if (out === null) return null;
	const pr: GhPr = JSON.parse(out);
	return {
		title: pr.title,
		body: pr.body,
		commitMessages: pr.commits.map((c) => `${c.messageHeadline}\n\n${c.messageBody}`),
		files: pr.files.map((f) => f.path),
		comments: pr.comments.map((c) => c.body)
	};
}

// No PR yet: the first commit subject becomes the title, so judge that and the diff.
async function fromBranch(): Promise<PrFacts> {
	const log = await run(['git', 'log', '--reverse', '--format=%B%x00', `${BASE}..HEAD`]);
	const files = await run(['git', 'diff', '--name-only', `${BASE}...HEAD`]);
	if (log === null || files === null) throw new Error(`pr-check: cannot compare with ${BASE}`);
	const commitMessages = log
		.split('\0')
		.map((m) => m.trim())
		.filter(Boolean);
	if (commitMessages.length === 0) throw new Error(`pr-check: no commits ahead of ${BASE}`);
	return {
		title: commitMessages[0].split('\n')[0],
		body: null,
		commitMessages,
		files: files.split('\n').filter(Boolean),
		comments: []
	};
}

const number = process.argv[2];
const facts = (await fromPullRequest(number)) ?? (number ? null : await fromBranch());
if (facts === null) throw new Error(`pr-check: cannot read PR ${number}`);

const problems = checkPr(facts);
for (const problem of problems) console.error(`pr-check: ${problem}`);
if (problems.length > 0) process.exit(1);
console.log(`pr-check: ok (${facts.body === null ? 'branch only, no PR yet' : 'PR'})`);
