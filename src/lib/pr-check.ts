/** What `scripts/pr-check.ts` reads from a PR; `body` is null while no PR exists (local run). */
export interface PrFacts {
	readonly title: string;
	readonly body: string | null;
	readonly commitMessages: readonly string[];
	readonly files: readonly string[];
	readonly comments: readonly string[];
}

const TYPES = 'feat|fix|docs|refactor|test|chore|build|ci|perf|revert|style';
const TITLE = new RegExp(`^(?:${TYPES})(?:\\([^()\\s]+\\))?!?: (\\S.*)$`);
const ATTRIBUTION = /^\s*(?:co-authored-by:|[^\w\n]*generated with\b)/im;
const HAND_TEST = /^#{1,6}\s*how to test by hand\b/im;
const SCREENSHOT = /!\[[^\]]*\]\([^)\s]+\)|<img\s[^>]*src=|htmlpreview\.github\.io/i;

/** Paths whose change a person can see, so the PR owes a screenshot and a hand test. */
export function isUiPath(path: string): boolean {
	return path.endsWith('.svelte') || path === 'src/app.css' || path.startsWith('src/lib/design/');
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

	if (facts.files.some(isUiPath)) {
		if (body.trim() !== '' && !HAND_TEST.test(body)) {
			problems.push('UI paths changed: the body needs a "How to test by hand" section.');
		}
		if (![body, ...facts.comments].some((text) => SCREENSHOT.test(text))) {
			problems.push(
				'UI paths changed: add a screenshot (image or htmlpreview link) to the PR body or a comment.'
			);
		}
	}
	return problems;
}
