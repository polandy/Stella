import { describe, expect, it } from 'bun:test';
import {
	bunTestStep,
	coverageStep,
	exitCodeOf,
	formatStep,
	lintStep,
	lockFailures,
	lockStep,
	parseNameStatus,
	planFor,
	render,
	strictStep,
	typesStep,
	type Change,
	type Ran,
	type Step
} from './quick-check';

const changed = (...paths: string[]): Change[] => paths.map((path) => ({ status: 'M', path }));
const ran = (out: string, code: number | null = 0): Ran => ({ code, out, stdout: out });
const failure = (where: string, text = 'wrong') => ({ where, text, alone: 'bun run it' });

describe('parseNameStatus', () => {
	it('keeps spaces and brackets of a path', () => {
		expect(parseNameStatus('M\0src/a b/[id]/x.ts\0D\0src/gone.ts\0')).toEqual([
			{ status: 'M', path: 'src/a b/[id]/x.ts' },
			{ status: 'D', path: 'src/gone.ts' }
		]);
	});

	it('is empty for an empty diff', () => {
		expect(parseNameStatus('')).toEqual([]);
	});
});

describe('planFor', () => {
	it('checks the changed files alone for an ordinary change', () => {
		expect(planFor(changed('src/lib/a.ts', 'src/lib/B.svelte'))).toEqual({
			format: ['src/lib/a.ts', 'src/lib/B.svelte'],
			lint: ['src/lib/a.ts', 'src/lib/B.svelte'],
			types: true,
			suite: false
		});
	});

	it('leaves formatting, lint and types out for documents', () => {
		expect(planFor(changed('docs/dev/x.md'))).toEqual({
			format: [],
			lint: [],
			types: false,
			suite: false
		});
	});

	it('never hands a deleted file to a tool, and runs the whole suite for it', () => {
		expect(planFor([{ status: 'D', path: 'src/lib/a.ts' }])).toEqual({
			format: [],
			lint: [],
			types: true,
			suite: true
		});
	});

	it('keeps the affected tests for a deleted document', () => {
		expect(planFor([{ status: 'D', path: 'docs/dev/x.md' }]).suite).toBe(false);
	});

	it.each([
		'drizzle/0099_x.sql',
		'bun.lock',
		'package.json',
		'bunfig.toml',
		'tsconfig.json',
		'src/lib/i18n/test-preload.ts',
		'src/app.css'
	])('runs the whole suite for %s, which no test imports', (path) => {
		expect(planFor(changed(path)).suite).toBe(true);
	});

	it.each(['src/lib/a.js', 'src/lib/a.json', 'vite.config.ts'])(
		'checks the types for %s',
		(path) => {
			expect(planFor(changed(path)).types).toBe(true);
		}
	);

	it.each(['eslint.config.js', 'eslint-rules/magic-strings.js', 'long-files.json', 'bun.lock'])(
		'lints everything when %s changes',
		(path) => {
			expect(planFor(changed(path)).lint).toEqual(['.']);
		}
	);

	it.each(['.prettierrc', '.prettierignore', 'bun.lock'])(
		'formats everything when %s changes',
		(path) => {
			expect(planFor(changed(path)).format).toEqual(['.']);
		}
	);
});

describe('formatStep', () => {
	it('is green only when prettier says so', () => {
		expect(formatStep(ran('All matched files use Prettier code style!')).state).toBe('ok');
		expect(formatStep(ran('')).state).toBe('crashed');
	});

	it('names each unformatted file and how to fix it', () => {
		const out =
			'Checking formatting...\n[warn] src/lib/a b.ts\n[warn] Code style issues found in the above file. Run Prettier with --write to fix.';
		const step = formatStep(ran(out, 1));

		expect(step.state).toBe('red');
		expect(step.failures).toEqual([
			{
				where: 'src/lib/a b.ts',
				text: 'not formatted',
				alone: "bunx prettier --write 'src/lib/a b.ts'"
			}
		]);
	});

	it('names a file prettier cannot parse', () => {
		const step = formatStep(ran("[error] src/a.ts: SyntaxError: ';' expected. (3:4)", 2));

		expect(step.state).toBe('red');
		expect(step.failures[0]?.where).toBe('src/a.ts');
		expect(step.failures[0]?.text).toBe("SyntaxError: ';' expected. (3:4)");
	});

	it('is a crash when prettier fails without naming a file', () => {
		expect(formatStep(ran('[error] Cannot find package prettier-plugin-svelte', 2)).state).toBe(
			'crashed'
		);
	});
});

describe('lintStep', () => {
	const result = (messages: object[]) =>
		JSON.stringify([
			{ filePath: '/repo/src/a.ts', messages },
			{ filePath: '/repo/b.ts', messages: [] }
		]);

	it('counts the files it really checked', () => {
		expect(lintStep(ran(result([])), '/repo')).toMatchObject({ state: 'ok', count: 2 });
	});

	it('gives file, line and rule', () => {
		const out = result([
			{ severity: 1, line: 3, message: 'Magic string.', ruleId: 'magic' },
			{ severity: 2, line: 7, message: 'No any.', ruleId: 'no-any' }
		]);

		expect(lintStep(ran(out, 1), '/repo')).toMatchObject({
			state: 'red',
			failures: [
				{
					where: 'src/a.ts:7',
					text: 'No any. (no-any)',
					alone: "bunx eslint --quiet 'src/a.ts'"
				}
			]
		});
	});

	it('does not fail for a warning', () => {
		const out = result([{ severity: 1, line: 3, message: 'Magic string.', ruleId: 'magic' }]);

		expect(lintStep(ran(out), '/repo').state).toBe('ok');
	});

	it('is a crash without a readable result, or with a failing exit and no finding', () => {
		expect(lintStep(ran('Oops: config broken', 2), '/repo').state).toBe('crashed');
		expect(lintStep(ran('', 0), '/repo').state).toBe('crashed');
		expect(lintStep(ran(result([]), 2), '/repo').state).toBe('crashed');
	});
});

describe('typesStep', () => {
	it('is green only once svelte-check completed', () => {
		expect(typesStep(ran('1 START "/repo"\n1 COMPLETED 9 FILES 0 ERRORS')).state).toBe('ok');
		expect(typesStep(ran('1 START "/repo"')).state).toBe('crashed');
	});

	it('gives file, line and message', () => {
		const out =
			'1 ERROR "src/routes/(app)/[id]/a.ts" 12:3 "Type \\"x\\" is wrong.\\nSecond line"\n1 COMPLETED 9 FILES 1 ERRORS';

		expect(typesStep(ran(out, 1))).toMatchObject({
			state: 'red',
			failures: [
				{
					where: 'src/routes/(app)/[id]/a.ts:12',
					text: 'Type "x" is wrong. Second line',
					alone: 'bun run check'
				}
			]
		});
	});
});

describe('strictStep', () => {
	it('passes on the ratchet’s own verdict', () => {
		expect(strictStep(ran('', 0)).state).toBe('ok');
	});

	it('shows a file over its baseline and how to see the lines', () => {
		const step = strictStep(
			ran('regression  src/a.ts: 3 errors, baseline 2\n\nFix the new errors', 1)
		);

		expect(step.state).toBe('red');
		expect(step.failures).toHaveLength(1);
		expect(step.failures[0]).toMatchObject({ where: 'src/a.ts', text: '3 errors, baseline 2' });
		expect(step.failures[0]?.alone).toContain(
			"tsconfig.strict.json --output machine | grep -F 'src/a.ts'"
		);
	});

	it('asks for the smaller baseline when errors went away', () => {
		const step = strictStep(ran('stale       src/a.ts: 1 errors, baseline 2', 1));

		expect(step.failures[0]?.text).toBe('1 errors, baseline 2: the baseline must shrink');
		expect(step.failures[0]?.alone).toBe('bun run types:ratchet --update');
	});

	it('is a crash when the ratchet throws or does not finish', () => {
		expect(strictStep(ran('error: ENOENT', 1)).state).toBe('crashed');
		expect(strictStep(ran('svelte-check did not finish', 2)).state).toBe('crashed');
	});
});

describe('bunTestStep', () => {
	const FAILED = [
		'bun test v1.4.5',
		'',
		'src/lib/b.test.ts:',
		'',
		'# Unhandled error between tests',
		'-------------------------------',
		"error: Cannot find module './missing' from '/repo/src/lib/b.test.ts'",
		'-------------------------------',
		'',
		'src/lib/a.test.ts:',
		'4 |   expect(f()).toBe(3);',
		'                  ^',
		'error: expect(received).toBe(expected)',
		'',
		'Expected: 3',
		'Received: 1',
		'',
		'      at helper (/repo/src/lib/helper.ts:9:1)',
		'      at <anonymous> (/repo/src/lib/a.test.ts:4:15)',
		'(fail) group > adds [0.08ms]',
		'',
		' 1 pass',
		' 2 fail',
		'Ran 3 tests across 2 files. [7.00ms]'
	].join('\n');

	it('gives the line in the test, what was wrong and the command for that file', () => {
		const step = bunTestStep('guards', ran(FAILED, 1), '/repo');

		expect(step.state).toBe('red');
		expect(step.failures[1]).toEqual({
			where: 'src/lib/a.test.ts:4',
			text: '"group > adds": expect(received).toBe(expected) Expected: 3 Received: 1',
			alone: "bun test './src/lib/a.test.ts'"
		});
	});

	it('names a test file that cannot be imported', () => {
		expect(bunTestStep('guards', ran(FAILED, 1), '/repo').failures[0]).toEqual({
			where: 'src/lib/b.test.ts',
			text: "Cannot find module './missing' from 'src/lib/b.test.ts'",
			alone: "bun test './src/lib/b.test.ts'"
		});
	});

	// Under load `bun test --parallel` prints an error below the header of another file.
	it('takes the file from the error, not from the header above it', () => {
		const step = bunTestStep(
			'suite',
			ran(FAILED.replaceAll('.test.ts:\n', '.other.test.ts:\n'), 1),
			'/repo'
		);

		expect(step.failures.map((f) => f.where)).toEqual(['src/lib/b.test.ts', 'src/lib/a.test.ts:4']);
	});

	it('reads a path below a route group', () => {
		const out = FAILED.replaceAll('src/lib/a.test.ts', 'src/routes/(app)/[id]/a.test.ts');

		expect(bunTestStep('guards', ran(out, 1), '/repo').failures[1]?.where).toBe(
			'src/routes/(app)/[id]/a.test.ts:4'
		);
	});

	it('names a test that failed without an error, such as a timeout', () => {
		const out = 'src/a.test.ts:\n(fail) waits [5000.00ms]\n\nRan 1 test across 1 file. [5.00s]';

		expect(bunTestStep('guards', ran(out, 1), '/repo').failures[0]).toMatchObject({
			where: 'src/a.test.ts',
			text: '"waits": failed'
		});
	});

	it('counts the tests', () => {
		const step = bunTestStep('guards', ran('Ran 1204 tests across 40 files. [1.00s]'), '/repo');

		expect(step).toMatchObject({ state: 'ok', count: 1204 });
	});

	it('takes no affected test as a result, but no guard as a crash', () => {
		const none = ran(
			'--changed: no changed files, nothing to run\nRan 0 tests across 0 files. [1ms]'
		);

		expect(bunTestStep('affected', none, '/repo')).toMatchObject({ state: 'ok', count: 0 });
		expect(bunTestStep('guards', none, '/repo').state).toBe('crashed');
	});

	it('is a crash without a summary, or with a failing exit and no failure', () => {
		expect(bunTestStep('affected', ran(''), '/repo').state).toBe('crashed');
		expect(bunTestStep('affected', ran('Ran 3 tests across 1 file. [1ms]', 1), '/repo').state).toBe(
			'crashed'
		);
	});
});

describe('coverageStep', () => {
	const unrun = [
		'src/a.ts: no unit test runs changed line 3-5, 9; add a test that fails without them, or mark them `// untested: <reason>` (docs/dev/08 §8.4).'
	];

	it('gives the first line no test runs', () => {
		expect(coverageStep(unrun, false).failures[0]).toMatchObject({
			where: 'src/a.ts:3',
			text: 'no unit test runs changed line 3-5, 9; add a test that fails without them, or mark them `// untested: <reason>` (docs/dev/08 §8.4).'
		});
	});

	it('does not offer the mark while the tests are locked', () => {
		expect(coverageStep(unrun, true).failures[0]?.text).toBe(
			'no unit test runs changed line 3-5, 9; add a test that fails without them (docs/dev/08 §8.4).'
		);
	});

	it('is green without a problem', () => {
		expect(coverageStep([], false).state).toBe('ok');
	});
});

describe('lockFailures', () => {
	const wheres = (changes: Change[]) => lockFailures(changes, [], false).map((f) => f.where);

	it.each(['M', 'D', 'T'])('refuses status %s on a test of the locked commit', (status) => {
		expect(wheres([{ status, path: 'src/lib/a.test.ts' }])).toEqual(['src/lib/a.test.ts']);
	});

	it('refuses a rename, which arrives as a deletion and an addition', () => {
		expect(
			wheres([
				{ status: 'D', path: 'src/a.test.ts' },
				{ status: 'A', path: 'src/b.test.ts' }
			])
		).toEqual(['src/a.test.ts']);
	});

	it('allows new tests, new helpers and ordinary source', () => {
		expect(
			wheres([
				{ status: 'A', path: 'src/lib/new.test.ts' },
				{ status: 'A', path: 'eslint-rules/new.test.ts' },
				{ status: 'A', path: 'src/lib/server/testing/new-fake.ts' },
				{ status: 'M', path: 'src/lib/a.ts' },
				{ status: 'D', path: 'src/lib/old.ts' },
				{ status: 'M', path: 'docs/dev/x.md' }
			])
		).toEqual([]);
	});

	it.each([
		'src/lib/quick-check.ts',
		'src/lib/pr-check-decisions.ts',
		'src/lib/changed-coverage.ts',
		'src/lib/types-ratchet.ts',
		'src/lib/spec-coverage.ts',
		'src/lib/ci-reuse.ts',
		'src/lib/server/domain/testing/clock.ts',
		'src/lib/server/domain/gifts/gifts.fixture.ts',
		'src/lib/import/fixtures/card.vcf',
		'src/lib/i18n/test-preload.ts',
		'src/lib/graph/phone-tree-testing.ts',
		'src/lib/server/domain/immich/test-library.ts',
		'src/lib/server/immich/fake-gateway.ts',
		'src/lib/design/css-tokens.ts',
		'e2e/app.ts',
		'vite.config.ts',
		'playwright.config.ts'
	])('refuses a change to %s, which decides what a test says', (path) => {
		expect(wheres(changed(path))).toEqual([path]);
	});

	it.each([
		'eslint.config.js',
		'eslint-rules/magic-strings.js',
		'scripts/new.ts',
		'.claude/settings.json',
		'.github/workflows/ci.yml',
		'CLAUDE.md',
		'AGENTS.md',
		'tsconfig.strict.json',
		'types-baseline.json',
		'long-files.json',
		'comment-style-files.json',
		'bunfig.toml',
		'.prettierrc',
		'.prettierignore',
		'.gitignore',
		'src/lib/.prettierrc',
		'src/lib/.prettierignore',
		'src/lib/.gitignore',
		'src/.editorconfig',
		'src/prettier.config.js',
		'src/tsconfig.json'
	])('refuses the rule file %s, new or changed', (path) => {
		expect(wheres([{ status: 'A', path }])).toEqual([path]);
		expect(wheres(changed(path))).toEqual([path]);
	});

	it('refuses package.json only for what steers the tools', () => {
		expect(lockFailures(changed('package.json'), [], false)).toEqual([]);
		expect(lockFailures(changed('package.json'), [], true)[0]?.where).toBe('package.json');
	});

	const written = (path: string, ...lines: string[]) =>
		lockFailures(
			[],
			[{ path, text: lines.join('\n'), lines: lines.map((_, i) => i + 1) }],
			false
		).map((f) => f.where);

	it.each([
		'// eslint-disable-next-line no-any',
		'// @ts-ignore',
		'// @ts-expect-error wrong',
		'// @ts-nocheck',
		'run(); // untested: the browser only'
	])('refuses the added line %s', (line) => {
		expect(written('src/lib/a.ts', 'const a = 1;', line)).toEqual(['src/lib/a.ts:2']);
	});

	it.each([
		'it.skip("x", () => {});',
		'test.only("x", () => {});',
		'describe.todo("x");',
		'describe.concurrent.skip("x", () => {});',
		'it.skipIf(true)("x", () => {});',
		'test.failing("x", () => {});',
		'xit("x", () => {});',
		'xtest.each([1])("x", () => {});',
		'xdescribe("x", () => {});'
	])('refuses the switched-off test %s in a new test file', (line) => {
		expect(written('src/lib/new.test.ts', line)).toEqual(['src/lib/new.test.ts:1']);
	});

	it('leaves the same words in product code and in ordinary tests alone', () => {
		expect(
			written('src/lib/a.ts', 'row.todo.dueOn;', "t('contact.home.only');", 'it.skip();')
		).toEqual([]);
		expect(written('src/lib/a.test.ts', 'expect(row.todo.only).toBe(1);')).toEqual([]);
	});

	it('judges added lines, not the old ones around them', () => {
		const text = '// @ts-ignore\nconst a = 1;';

		expect(lockFailures([], [{ path: 'src/a.ts', text, lines: [2] }], false)).toEqual([]);
	});
});

describe('lockStep', () => {
	it('is red for any breach and green for none', () => {
		expect(lockStep([failure('src/a.test.ts')]).state).toBe('red');
		expect(lockStep([]).state).toBe('ok');
	});
});

describe('render', () => {
	const ok = (name: string, count?: number): Step => ({ name, state: 'ok', failures: [], count });
	const red = (name: string, ...failures: Step['failures']): Step => ({
		name,
		state: 'red',
		failures
	});
	const crashed = (name: string): Step => ({
		name,
		state: 'crashed',
		failures: [],
		why: 'exit 2: Cannot find package'
	});
	const facts = {
		diff: ['src/a.ts'],
		locked: false,
		unchecked: 'the whole unit suite, e2e, pr-check',
		log: '/git/last.log',
		seconds: 32
	};

	it('is one line on green, with what was not checked', () => {
		expect(render([ok('format', 1), ok('affected', 0)], facts)).toBe(
			'quick check GREEN: 1 changed file, format(1) affected(0), 32 s. NOT checked: the whole unit suite, e2e, pr-check.'
		);
	});

	it('gives each failure its place, text and command', () => {
		const text = render([ok('format'), red('types', failure('src/a.ts:3'))], facts);

		expect(text.split('\n')).toEqual([
			'quick check RED: 1 of 2 steps failed',
			'types  src/a.ts:3  wrong',
			'  alone: bun run it',
			'NOT checked: the whole unit suite, e2e, pr-check. Full output: /git/last.log'
		]);
	});

	it('says how many failures it cut', () => {
		const many = Array.from({ length: 12 }, (_, i) => failure(`src/a.ts:${i + 1}`));
		const text = render([red('types', ...many)], facts);

		expect(text).toContain('src/a.ts:5 ');
		expect(text).not.toContain('src/a.ts:6 ');
		expect(text).toContain('types: 7 more failures cut');
	});

	it('stays short and keeps the last line when many steps fail with long texts', () => {
		const long = Array.from({ length: 5 }, (_, i) => failure(`src/a.ts:${i}`, 'x'.repeat(5000)));
		const text = render(
			['format', 'lint', 'types', 'strict', 'guards', 'coverage'].map((n) => red(n, ...long)),
			facts
		);

		expect(text.length).toBeLessThanOrEqual(6000);
		expect(text.split('\n').length).toBeLessThanOrEqual(40);
		expect(text).toContain('output cut');
		expect(text.split('\n').at(-1)).toContain('NOT checked:');
	});

	it('never says green when a step crashed, and does not count it as a wrong line of code', () => {
		const text = render([ok('format'), crashed('lint')], facts);

		expect(text).toStartWith('quick check NOT FINISHED, this is not green: lint');
		expect(text).toContain('exit 2: Cannot find package');
		expect(text).toContain('bun install --frozen-lockfile');
		expect(text).not.toContain('GREEN');
	});

	it('shows both when one step is red and another crashed', () => {
		const text = render([red('types', failure('src/a.ts:3')), crashed('lint')], facts);

		expect(text).toStartWith('quick check RED: 1 of 2 steps failed, NOT FINISHED: lint');
	});

	it('marks a failure outside the own diff', () => {
		const text = render([red('types', failure('src/other.ts:3'), failure('src/a.ts:1'))], facts);

		expect(text).toContain('src/other.ts:3 (not in your diff)  wrong');
		expect(text).toContain('src/a.ts:1  wrong');
		expect(text).toContain('BLOCKED: red before my change');
	});

	it('marks a failing guard outside the diff, but not a test the change reaches', () => {
		const failed = failure('src/other.test.ts:3');

		expect(render([red('guards', failed)], facts)).toContain('(not in your diff)');
		expect(render([red('affected', failed)], facts)).not.toContain('not in your diff');
	});

	it('says who shrinks a baseline while locked', () => {
		const steps = [strictStep(ran('stale       src/a.ts: 1 errors, baseline 2', 1))];

		expect(render(steps, { ...facts, locked: true })).toContain('BLOCKED: baseline must shrink');
		expect(render(steps, facts)).not.toContain('BLOCKED: baseline must shrink');
	});

	it('exits 0 on green, 1 on red, 2 when only a crash is left', () => {
		expect(exitCodeOf([ok('format')])).toBe(0);
		expect(exitCodeOf([crashed('lint'), red('types', failure('a'))])).toBe(1);
		expect(exitCodeOf([ok('format'), crashed('lint')])).toBe(2);
	});
});
