import { describe, expect, it } from 'bun:test';
import { checkPr, isUiPath, type PrFacts } from './pr-check';

const BODY = `What changed.

## How to test by hand

- [ ] open the page
`;

const base: PrFacts = {
	title: 'fix(auth): reject expired sessions',
	body: 'Rejects expired sessions at the edge.',
	commitMessages: ['fix(auth): reject expired sessions'],
	files: ['src/lib/server/auth/session.ts'],
	comments: []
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
			'UI paths changed: add a screenshot (image or htmlpreview link) to the PR body or a comment.'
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

	it('are not asked of a body-less local run, only of a PR', () => {
		expect(problems({ ...ui, body: null })).toEqual([]);
	});

	it('are not asked of a non-UI diff', () => {
		expect(problems({ body: 'Server only.' })).toEqual([]);
	});
});

describe('attribution', () => {
	it('does not mistake prose for a "Generated with" line', () => {
		expect(problems({ body: 'The report is generated with the seed data.' })).toEqual([]);
	});
});
