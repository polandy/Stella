import { decisionProblems, type ChangedDoc } from './pr-check-decisions';

/** What `scripts/pr-check.ts` reads from a PR; `body` is null while no PR exists (local run). */
export interface PrFacts {
	readonly title: string;
	readonly body: string | null;
	readonly commitMessages: readonly string[];
	readonly files: readonly string[];
	/** Every path in the PR head's tree; null when unknown. */
	readonly tracked: readonly string[] | null;
	readonly comments: readonly string[];
	/** The `docs/` files the PR writes; null when unknown (local run). */
	readonly docs: readonly ChangedDoc[] | null;
	/** The branch's own commits, oldest first. */
	readonly commits: readonly CommitChange[];
}

export interface CommitChange {
	readonly sha: string;
	readonly subject: string;
	/** Paths the commit writes; deletions and unchanged renames are left out. */
	readonly paths: readonly string[];
}

// -z keeps paths unquoted; %x01 starts each commit.
export const LOG_ARGS = [
	'log',
	'--reverse',
	'--topo-order',
	'--no-merges',
	'--name-status',
	'-M',
	'-z',
	'--format=%x01%H%x00%s'
] as const;

/** Reads the output of `git` run with `LOG_ARGS`. */
export function parseCommitLog(log: string): CommitChange[] {
	return log
		.split('\x01')
		.filter(Boolean)
		.map((entry) => {
			const [sha = '', subject = '', ...fields] = entry.split('\0');
			const rest = fields.map((field) => field.replace(/^\n/, '')).filter(Boolean);
			const paths: string[] = [];
			while (rest.length > 0) {
				const status = rest.shift() ?? '';
				if (status.startsWith('R')) rest.shift();
				const path = rest.shift();
				if (path !== undefined && status !== 'D' && status !== 'R100') paths.push(path);
			}
			return { sha, subject, paths };
		});
}

const TYPES = 'feat|fix|docs|refactor|test|chore|build|ci|perf|revert|style';
const TITLE = new RegExp(`^(?:${TYPES})(?:\\([^()\\s]+\\))?!?: (\\S.*)$`);
const ATTRIBUTION = /^\s*(?:co-authored-by:|[^\w\n]*generated with\b)/im;
const HAND_TEST = /^#{1,6}\s*how to test by hand\b/im;
const SCREENSHOT =
	/!\[[^\]]*\]\(https?:\/\/[^)\s]+\)|<img\s[^>]*src=["']?https?:\/\/|htmlpreview\.github\.io/i;

/** Paths whose change a person can see, so the PR owes a screenshot and a hand test. */
export function isUiPath(path: string): boolean {
	return path.endsWith('.svelte') || path === 'src/app.css' || path.startsWith('src/lib/design/');
}

const BEHAVIOUR_TITLE = /^(?:feat|fix)\b/;
const BEHAVIOUR_KEEPING_COMMIT = /^(?:refactor|style)\b/;
const UNIT_TEST = /^(?:src|eslint-rules)\/.*\.test\.ts$/;
const SOURCE = /^(?:src\/.*\.ts|eslint-rules\/.*\.(?:js|ts))$/;
const NOT_SOURCE = /\.(?:test|d)\.ts$|\/testing\/|^src\/lib\/i18n\/messages\//;

export const isSource = (path: string) => SOURCE.test(path) && !NOT_SOURCE.test(path);

/** The breach when source first changes no later than the unit tests do (docs/dev/08 §8.4). */
function testFirstProblem(commits: readonly CommitChange[]): string | null {
	const judged = commits.filter((c) => !BEHAVIOUR_KEEPING_COMMIT.test(c.subject));
	const firstTest = judged.findIndex((c) => c.paths.some((p) => UNIT_TEST.test(p)));
	const source = judged.find((c) => c.paths.some(isSource));
	if (firstTest === -1 || source === undefined || firstTest < judged.indexOf(source)) return null;
	return `Test-first order: ${source.sha.slice(0, 7)} "${source.subject}" changes source no later than the first unit test change; commit the failing test on its own first (docs/dev/08 §8.10).`;
}

// A backtick run with more backticks on its line is an inline span, not a fence.
// Indented 4+ columns it is a fence only when its own indented block closes it; else it is code.
const FENCE = new RegExp(
	'^(?: {0,3}(`{3,}(?=[^`\\n]*$)|~{3,})[^\\n]*\\n[\\s\\S]*?(?:^[ \\t]*\\1[`~]*[ \\t]*$|(?![\\s\\S]))' +
		'|([ \\t]*)(`{3,}(?=[^`\\n]*$)|~{3,})[^\\n]*\\n(?:(?:\\2[^\\n]*|[ \\t]*)\\n)*?\\2 {0,3}\\3[`~]*[ \\t]*$)',
	'gm'
);
const CODE_SPAN = /`([^`\n]+)`/g;
const REPO_PATH =
	/^(?:src|docs|e2e|scripts|drizzle|eslint-rules|static|\.github|\.claude)\/[\w@.()+\-/[\]]+\.\w+$/;

/** Repo files the body names in backticks that exist neither at the head nor among the PR's changed paths. */
function missingNamedFiles(body: string, tracked: readonly string[], files: readonly string[]) {
	const known = new Set([...tracked, ...files]);
	const named = [...body.replace(FENCE, '').matchAll(CODE_SPAN)].map((m) => (m[1] ?? '').trim());
	return [...new Set(named)].filter((name) => REPO_PATH.test(name) && !known.has(name));
}

const ATTRIBUTION_PROBLEM = 'attribution line (Co-Authored-By / "Generated with").';

/** Every rule the PR breaks, as a sentence each; empty when it may go to review. */
export function checkPr(facts: PrFacts): string[] {
	const problems: string[] = [];

	const summary = TITLE.exec(facts.title)?.[1];
	if (summary === undefined) {
		problems.push(
			`Title "${facts.title}" is not a Conventional Commit: \`type(scope)?: summary\`.`
		);
	} else if (summary !== summary.charAt(0).toLowerCase() + summary.slice(1)) {
		problems.push(`Title summary must start lower-case, got "${summary}".`);
	}

	if (BEHAVIOUR_TITLE.test(facts.title)) {
		const breach = testFirstProblem(facts.commits);
		if (breach !== null) problems.push(breach);
	}

	facts.commitMessages.forEach((message, index) => {
		if (ATTRIBUTION.test(message))
			problems.push(`Commit ${index + 1} carries an ${ATTRIBUTION_PROBLEM}`);
	});

	if (facts.body === null) return problems;
	const body = facts.body;
	if (body.trim() === '') {
		problems.push('The PR body is empty: say what changed and why.');
	} else if (ATTRIBUTION.test(body)) {
		problems.push(`The PR body carries an ${ATTRIBUTION_PROBLEM}`);
	}

	if (facts.docs !== null) problems.push(...decisionProblems(body, facts.docs));

	if (facts.tracked !== null) {
		for (const name of missingNamedFiles(body, facts.tracked, facts.files)) {
			problems.push(
				`The PR body names \`${name}\`, which is not in the repository at the PR head; fix the claim or add the file.`
			);
		}
	}

	if (facts.files.some(isUiPath)) {
		if (body.trim() !== '' && !HAND_TEST.test(body)) {
			problems.push('UI paths changed: the body needs a "How to test by hand" section.');
		}
		if (![body, ...facts.comments].some((text) => SCREENSHOT.test(text))) {
			problems.push(
				'UI paths changed: add a screenshot (image or htmlpreview link) to the PR body or a comment; pictures go to an assets/pr-<n>-<slug> branch, see 08-coding-guidelines §8.10.'
			);
		}
	}
	return problems;
}
