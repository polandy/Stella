import { describe, expect, it } from 'bun:test';
import {
	checkPr,
	isUiPath,
	LOG_ARGS,
	parseCommitLog,
	type CommitChange,
	type PrFacts
} from './pr-check';

const BODY = `What changed.

## How to test by hand

- [ ] open the page
`;

const base: PrFacts = {
	title: 'fix(auth): reject expired sessions',
	body: 'Rejects expired sessions at the edge.',
	commitMessages: ['fix(auth): reject expired sessions'],
	files: ['src/lib/server/auth/session.ts'],
	tracked: ['src/lib/server/auth/session.ts', 'docs/dev/08-coding-guidelines.md'],
	comments: [],
	docs: [],
	commits: []
};

const problems = (facts: Partial<PrFacts>) => checkPr({ ...base, ...facts });

describe('isUiPath', () => {
	it('counts components, routes and styles, not server code', () => {
		expect(isUiPath('src/routes/(app)/gifts/+page.svelte')).toBe(true);
		expect(isUiPath('src/lib/components/ui/Button.svelte')).toBe(true);
		expect(isUiPath('src/app.css')).toBe(true);
		expect(isUiPath('src/lib/server/auth/session.ts')).toBe(false);
		expect(isUiPath('docs/dev/05-ui-design-system.md')).toBe(false);
	});
});

describe('title', () => {
	it('accepts a conventional title with scope, bang and plain form', () => {
		for (const title of ['feat(people): add quick-add', 'chore!: drop node', 'docs: expand spec']) {
			expect(problems({ title })).toEqual([]);
		}
	});

	it('rejects a title without a type', () => {
		expect(problems({ title: 'Add quick-add sheet' })).toEqual([
			'Title "Add quick-add sheet" is not a Conventional Commit: `type(scope)?: summary`.'
		]);
	});

	it('rejects an unknown type', () => {
		expect(problems({ title: 'feature: add it' })[0]).toContain('is not a Conventional Commit');
	});

	it('rejects a capitalised summary', () => {
		expect(problems({ title: 'fix: Reject expired sessions' })).toEqual([
			'Title summary must start lower-case, got "Reject expired sessions".'
		]);
	});

	it('rejects an empty summary and a missing space', () => {
		expect(problems({ title: 'fix:' })[0]).toContain('is not a Conventional Commit');
		expect(problems({ title: 'fix:x' })[0]).toContain('is not a Conventional Commit');
	});
});

describe('body', () => {
	it('rejects an empty or blank body', () => {
		expect(problems({ body: '' })).toEqual(['The PR body is empty: say what changed and why.']);
		expect(problems({ body: '  \n ' })).toEqual([
			'The PR body is empty: say what changed and why.'
		]);
	});

	it('is skipped when there is no PR yet', () => {
		expect(problems({ body: null })).toEqual([]);
	});

	it('forbids attribution lines in body and commits', () => {
		expect(problems({ body: 'x\n\nCo-Authored-By: Someone <a@b.c>' })).toEqual([
			'The PR body carries an attribution line (Co-Authored-By / "Generated with").'
		]);
		expect(problems({ body: 'x\n🤖 Generated with a tool' })).toHaveLength(1);
		expect(problems({ commitMessages: ['fix: a\n\nco-authored-by: X <x@y.z>'] })).toEqual([
			'Commit 1 carries an attribution line (Co-Authored-By / "Generated with").'
		]);
	});
});

describe('UI changes', () => {
	const ui = { files: ['src/lib/components/ui/Button.svelte'] };

	it('need a hand-test section in the body', () => {
		expect(problems({ ...ui, comments: ['![shot](https://x/y.png)'] })).toEqual([
			'UI paths changed: the body needs a "How to test by hand" section.'
		]);
	});

	it('need a screenshot or preview link in the body or a comment', () => {
		expect(problems({ ...ui, body: BODY })).toEqual([
			'UI paths changed: add a screenshot (image or htmlpreview link) to the PR body or a comment; pictures go to an assets/pr-<n>-<slug> branch, see 08-coding-guidelines §8.10.'
		]);
	});

	it('pass with an image in a comment, in the body, or an htmlpreview link', () => {
		expect(problems({ ...ui, body: BODY, comments: ['![a](https://x/a.png)'] })).toEqual([]);
		expect(problems({ ...ui, body: `${BODY}\n<img src="https://x/a.png">` })).toEqual([]);
		expect(
			problems({ ...ui, body: BODY, comments: ['https://htmlpreview.github.io/?https://x/m.html'] })
		).toEqual([]);
	});

	it('a plain link is no screenshot', () => {
		expect(
			problems({ ...ui, body: BODY, comments: ['see https://example.com/page'] })
		).toHaveLength(1);
	});

	it('a placeholder or relative image is no screenshot', () => {
		const message =
			'UI paths changed: add a screenshot (image or htmlpreview link) to the PR body or a comment; pictures go to an assets/pr-<n>-<slug> branch, see 08-coding-guidelines §8.10.';
		for (const text of ['![shot](TODO)', '![shot](shot-light.png)', '<img src="shot.png">']) {
			expect(problems({ ...ui, body: `${BODY}\n${text}` })).toEqual([message]);
		}
	});

	it('are not asked of a body-less local run, only of a PR', () => {
		expect(problems({ ...ui, body: null })).toEqual([]);
	});

	it('are not asked of a non-UI diff', () => {
		expect(problems({ body: 'Server only.' })).toEqual([]);
	});
});

describe('files the body names', () => {
	const named = (body: string, more: Partial<PrFacts> = {}) => problems({ body, ...more });

	it('pass when they exist in the head tree', () => {
		expect(named('Documented in `docs/dev/08-coding-guidelines.md`.')).toEqual([]);
	});

	it('fail when a named file does not exist', () => {
		expect(named('Tests live in `src/lib/server/auth/gone.test.ts`.')).toEqual([
			'The PR body names `src/lib/server/auth/gone.test.ts`, which is not in the repository at the PR head; fix the claim or add the file.'
		]);
	});

	it('name each missing file once, even when repeated', () => {
		expect(named('`e2e/a.spec.ts` and again `e2e/a.spec.ts`, plus `docs/dev/nope.md`.')).toEqual([
			'The PR body names `e2e/a.spec.ts`, which is not in the repository at the PR head; fix the claim or add the file.',
			'The PR body names `docs/dev/nope.md`, which is not in the repository at the PR head; fix the claim or add the file.'
		]);
	});

	it('pass for a file the PR itself deletes', () => {
		expect(named('Removes `src/old.ts`.', { files: ['src/old.ts'] })).toEqual([]);
	});

	it('ignore globs, placeholders, URLs and names outside the repo folders', () => {
		expect(
			named(
				'See `src/**/*.test.ts`, `docs/dev/<n>.md`, `src/{a,b}.ts`, `https://x.org/src/a.ts`, `node_modules/x/y.js`, `package.json` and `foo.ts`.'
			)
		).toEqual([]);
	});

	it('are not judged inside a tilde fence', () => {
		expect(named('~~~\n`src/missing.ts`\n~~~\nafter')).toEqual([]);
	});

	it('are judged again after a fence closes', () => {
		expect(named('```\nx\n```\n`src/missing.ts`')).toHaveLength(1);
	});

	it('are judged after a line that opens with an inline triple-backtick span', () => {
		expect(named('```a``` is inline\n`src/missing.ts`')).toHaveLength(1);
	});

	it('are not judged inside a fence indented under a nested list item', () => {
		expect(
			named('- a\n  - b\n\n        ```\n        `src/missing.ts`\n        ```\nafter')
		).toEqual([]);
	});

	it('are judged after an unclosed triple backtick in a four-space indented code block', () => {
		expect(named('Example:\n\n    ```\n    code\n\nafter `src/missing.ts`')).toHaveLength(1);
	});

	it('are judged when a real fenced block follows an unclosed indented triple backtick', () => {
		expect(named('    ```\nafter `src/missing.ts`\n\n```\ncode\n```\n')).toHaveLength(1);
		expect(named('    ```\nafter `src/missing.ts`\n\n```ts\ncode\n```\n')).toHaveLength(1);
	});

	it('are judged after a tab-indented unclosed triple backtick', () => {
		expect(named('\t```\n`src/missing.ts`')).toHaveLength(1);
	});

	it('cover drizzle migrations', () => {
		expect(named('Adds `drizzle/0099_gone.sql`.')).toEqual([
			'The PR body names `drizzle/0099_gone.sql`, which is not in the repository at the PR head; fix the claim or add the file.'
		]);
	});

	it('are not judged without a PR body or in code fences', () => {
		expect(named('x', { body: null })).toEqual([]);
		expect(named('```\n`src/missing.ts`\n```')).toEqual([]);
	});

	it('are not judged when the tree is unknown', () => {
		expect(named('`src/missing.ts`', { tracked: null })).toEqual([]);
	});
});

describe('attribution', () => {
	it('does not mistake prose for a "Generated with" line', () => {
		expect(problems({ body: 'The report is generated with the seed data.' })).toEqual([]);
	});
});

describe('test-first order', () => {
	const commit = (subject: string, ...paths: string[]): CommitChange => ({
		sha: 'abc1234def',
		subject,
		paths
	});
	const TEST = 'src/lib/when/day.test.ts';
	const SOURCE = 'src/lib/when/day.ts';
	const BREACH =
		'Test-first order: abc1234 "fix(when): a day" changes source no later than the first unit test change; commit the failing test on its own first (docs/dev/08 §8.10).';

	it('rejects a test and its source in one commit', () => {
		expect(problems({ commits: [commit('fix(when): a day', TEST, SOURCE)] })).toEqual([BREACH]);
	});

	it('rejects source committed before the test', () => {
		const commits = [commit('fix(when): a day', SOURCE), commit('test(when): a day', TEST)];
		expect(problems({ commits })).toEqual([BREACH]);
	});

	it('accepts the test committed first, whatever later fix rounds change together', () => {
		const commits = [
			commit('fix(when): a day', TEST),
			commit('fix(when): read it', SOURCE),
			commit('fix(when): review round', TEST, SOURCE)
		];
		expect(problems({ commits })).toEqual([]);
	});

	it('asks it of feat titles too, with or without scope and bang', () => {
		const commits = [commit('fix(when): a day', TEST, SOURCE)];
		for (const title of ['feat: a day', 'feat(when)!: a day', 'fix!: a day']) {
			expect(problems({ title, commits })).toEqual([BREACH]);
		}
	});

	it('does not ask it of a change that adds no behaviour', () => {
		const commits = [commit('fix(when): a day', TEST, SOURCE)];
		for (const type of ['refactor', 'test', 'chore', 'ci', 'docs', 'build', 'perf', 'style']) {
			expect(problems({ title: `${type}: a day`, commits })).toEqual([]);
		}
	});

	it('lets a preparatory refactor or style commit come before the test', () => {
		const commits = [
			commit('refactor(when): split the parser', SOURCE),
			commit('style: format', SOURCE),
			commit('fix(when): a day', TEST),
			commit('fix(when): read it', SOURCE)
		];
		expect(problems({ commits })).toEqual([]);
	});

	it('takes no test change of a refactor or style commit as the failing test', () => {
		for (const prep of ['refactor(when): move the parser', 'style: format']) {
			const commits = [commit(prep, SOURCE, TEST), commit('fix(when): a day', SOURCE, TEST)];
			expect(problems({ commits })).toEqual([BREACH]);
		}
	});

	it('has nothing to order without both a unit test and source', () => {
		for (const paths of [
			[TEST],
			[SOURCE],
			['src/lib/components/ui/Button.svelte', 'e2e/a.spec.ts']
		]) {
			expect(problems({ commits: [commit('fix(when): a day', ...paths)] })).toEqual([]);
		}
		expect(problems({ commits: [] })).toEqual([]);
	});

	it('counts neither test support, catalogues, declarations nor files outside src as source', () => {
		const paths = [
			'src/lib/server/testing/db.ts',
			'src/lib/server/domain/testing/fake.ts',
			'src/lib/i18n/messages/en/people.ts',
			'src/app.d.ts',
			'scripts/pr-check.ts',
			'docs/dev/02-features.md',
			'eslint-rules/cast-baseline.json'
		];
		const commits = [commit('fix(when): a day', ...paths), commit('fix(when): test', TEST)];
		expect(problems({ commits })).toEqual([]);
	});

	it('counts the lint rules and their tests', () => {
		const commits = [
			commit(
				'fix(when): a day',
				'eslint-rules/magic-strings.js',
				'eslint-rules/magic-strings.test.ts'
			)
		];
		expect(problems({ commits })).toEqual([BREACH]);
	});
});

describe('parseCommitLog', () => {
	const entry = (sha: string, subject: string, ...changes: string[]) =>
		`\x01${sha}\x00${subject}\x00\n${changes.map((c) => `${c}\x00`).join('')}`;

	it('reads each commit with the paths it writes', () => {
		const log =
			entry('a1', 'fix: one', 'M\x00src/a.ts', 'A\x00src/a b.ts') +
			entry('b2', 'test: two', 'R087\x00src/old.ts\x00src/new.ts');
		expect(parseCommitLog(log)).toEqual([
			{ sha: 'a1', subject: 'fix: one', paths: ['src/a.ts', 'src/a b.ts'] },
			{ sha: 'b2', subject: 'test: two', paths: ['src/new.ts'] }
		]);
	});

	it('leaves out deletions and unchanged renames, which write no behaviour', () => {
		const log = entry('a1', 'fix: one', 'D\x00src/gone.ts', 'R100\x00src/old.ts\x00src/new.ts');
		expect(parseCommitLog(log)).toEqual([{ sha: 'a1', subject: 'fix: one', paths: [] }]);
	});

	it('reads an empty log and an empty commit', () => {
		expect(parseCommitLog('')).toEqual([]);
		expect(parseCommitLog('\x01a1\x00chore: nothing\x00')).toEqual([
			{ sha: 'a1', subject: 'chore: nothing', paths: [] }
		]);
	});

	it('asks git for oldest first, without merges, with renames detected', () => {
		expect(LOG_ARGS).toEqual([
			'log',
			'--reverse',
			'--topo-order',
			'--no-merges',
			'--name-status',
			'-M',
			'-z',
			'--format=%x01%H%x00%s'
		]);
	});
});
