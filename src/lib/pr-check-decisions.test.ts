import { describe, expect, it } from 'bun:test';
import { decisionProblems, parseChangedLines, type ChangedDoc } from './pr-check-decisions';

const PATH = 'docs/dev/features/2.25-gifts.md';
const TEXT = [
	'## 2.25 Gifts **[M3]**', // 1
	'',
	'### 2.25.2 The Gifts card', // 3
	'card',
	'#### Detail', // 5
	'detail',
	'```md',
	'### 2.25.3 Not a heading', // 8
	'```',
	'### 2.25.10 Later, *not* [now](x.md)', // 10
	'later'
].join('\n');

const changed = (...lines: number[]): ChangedDoc[] => [
	{ path: PATH, text: TEXT, changed: lines.map((line) => [line, line] as const) }
];
const body = (...items: string[]) => `What.\n\n## Decisions (self)\n\n${items.join('\n')}\n`;
const breach = (item: string) =>
	`Decision "${item}" links no spec section this PR changes; change the section it links, or say \`no spec impact: <reason>\` (docs/dev/08 §8.10).`;

describe('decisionProblems', () => {
	const problems = (item: string, docs = changed(4)) => decisionProblems(body(item), docs);

	it('fails an item that names no spec and no reason', () => {
		expect(problems('- Sort by name.')).toEqual([breach('Sort by name.')]);
	});

	it('fails an item linking a document the PR does not change', () => {
		const item = `Sort by name: ${PATH}`;

		expect(problems(`- ${item}`, [])).toEqual([breach(item)]);
	});

	it('passes a link to a changed document without a section', () => {
		expect(problems(`- Sort by name: [spec](${PATH}).`)).toEqual([]);
	});

	it.each([
		['its § number', `§2.25.2 in ${PATH}`],
		['its anchor', `[card](${PATH}#2252-the-gifts-card)`],
		['a parent §', `§2.25 in ${PATH}`],
		['a forge URL', `https://github.com/o/r/blob/abc/${PATH}#detail`],
		['an anchor of a marked-up heading', `${PATH}#225-gifts-m3`]
	])('passes a changed section named by %s', (_, ref) => {
		expect(problems(`- Sort: ${ref}`, changed(6))).toEqual([]);
	});

	it.each([
		['§ number', `§2.25.10 in ${PATH}`],
		['anchor', `${PATH}#22510-later-not-now`],
		['anchor no heading has', `${PATH}#gone`],
		['anchor of a fenced line', `${PATH}#2253-not-a-heading`]
	])('fails a section the PR leaves alone, named by %s', (_, ref) => {
		expect(problems(`- ${ref}`)).toEqual([expect.stringContaining('links no spec section')]);
	});

	it('does not count the next heading as part of a section', () => {
		expect(problems(`- §2.25.2 ${PATH}`, changed(10))).toHaveLength(1);
		expect(problems(`- §2.25.10 ${PATH}`, changed(10))).toEqual([]);
	});

	it('ignores a § that is no heading of the linked document', () => {
		expect(problems(`- As §8.10 asks: ${PATH}`)).toEqual([]);
	});

	it('passes when one of several links is changed', () => {
		expect(problems(`- §2.25.10 and §2.25.2: docs/dev/02-features.md, ${PATH}`)).toEqual([]);
	});

	it('passes "no spec impact" with a reason and fails it without', () => {
		expect(problems('- Internal name: no spec impact: wiring only.')).toEqual([]);
		expect(problems('- Internal name: no spec impact:')).toHaveLength(1);
	});

	it('judges every item, with its continuation lines', () => {
		const items = [
			'- One',
			`  ${PATH}`,
			'',
			'  more of one',
			'* Two',
			'10. Three',
			'',
			'Four in prose'
		];

		expect(problems(items.join('\n'))).toEqual([
			breach('Two'),
			breach('Three'),
			breach('Four in prose')
		]);
	});

	it.each([2, 3])('judges each item of a list indented by %d, nested ones with it', (width) => {
		const pad = ' '.repeat(width);
		const items = [
			'Intro: no spec impact: prose.',
			`${pad}- One: ${PATH}`,
			`${pad}- Two`,
			`${pad}  - nested in two`,
			'',
			`${pad}  more of two`,
			`${pad}- Three`,
			'',
			`${pad}Four in prose`
		];

		expect(problems(items.join('\n'))).toEqual([
			breach('Two - nested in two more of two'),
			breach('Three'),
			breach('Four in prose')
		]);
	});

	it('keeps an item nested under a numbered one and ends the list at a lesser indent', () => {
		expect(problems('1. One\n   - nested')).toEqual([breach('One - nested')]);
		expect(problems('1. One\n  - two')).toEqual([breach('One'), breach('two')]);
	});

	it('judges indented paragraphs apart', () => {
		expect(problems('  One\n\n  Two')).toEqual([breach('One'), breach('Two')]);
	});

	it('reads the quoted phrase as no reason, a reason in backticks as one', () => {
		expect(problems('- `no spec impact:` needs a reason')).toHaveLength(1);
		expect(problems('- Rename: no spec impact: `a.ts` only.')).toEqual([]);
	});

	it('opens no fence at an inline triple-backtick span', () => {
		const items = '- no spec impact: docs.\n\n```a``` inline: no spec impact: x.\n\n- Two';

		expect(problems(items)).toEqual([breach('Two')]);
	});

	it('cuts a long item in the message', () => {
		expect(problems(`- ${'a'.repeat(80)}`)).toEqual([breach(`${'a'.repeat(60)}…`)]);
	});

	it.each(['', 'None.', 'none', '- None.', '<!-- - hint -->', '### Data model'])(
		'passes a section holding only "%s"',
		(content) => {
			expect(problems(content)).toEqual([]);
		}
	);

	it('leaves no comment behind where removing one joins another', () => {
		expect(problems('<!<!-- a -->-- - hint -->')).toEqual([]);
	});

	it('ends the section at the next heading of its level, not at a deeper one', () => {
		const text = '## Decisions (self)\n\n### Data\n\n- One\n\n## Size\n\n- 700 lines\n';

		expect(decisionProblems(text, [])).toEqual([breach('One')]);
	});

	it('reads neither a body without the section nor one quoting it in a fence', () => {
		expect(decisionProblems('- Sort by name.', [])).toEqual([]);
		expect(decisionProblems('```\n## Decisions (self)\n- x\n```\n', [])).toEqual([]);
	});
});

describe('parseChangedLines', () => {
	it('reads the new-side lines of each file', () => {
		const diff = [
			'diff --git a/docs/a.md b/docs/a.md',
			'--- a/docs/a.md',
			'+++ b/docs/a.md',
			'@@ -1 +1 @@',
			'-a',
			'+++ b/docs/not-a-file.md',
			'@@ -4,0 +5,3 @@ heading',
			'@@ -9,2 +10,0 @@',
			'diff --git a/docs/gone.md b/docs/gone.md',
			'--- a/docs/gone.md',
			'+++ /dev/null',
			'@@ -1,3 +0,0 @@',
			'diff --git a/docs/b.md b/docs/b.md',
			'--- /dev/null',
			'+++ b/docs/b.md',
			'@@ -0,0 +1,2 @@'
		].join('\n');

		expect([...parseChangedLines(diff)]).toEqual([
			[
				'docs/a.md',
				[
					[1, 1],
					[5, 7],
					[10, 10]
				]
			],
			['docs/b.md', [[1, 2]]]
		]);
	});
});
