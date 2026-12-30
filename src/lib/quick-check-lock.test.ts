import { describe, expect, it } from 'bun:test';
import type { Change } from './quick-check';
import { lockFailures, lockStep } from './quick-check-lock';

const changed = (...paths: string[]): Change[] => paths.map((path) => ({ status: 'M', path }));

describe('lockFailures', () => {
	const wheres = (changes: Change[]) => lockFailures(changes, [], false, []).map((f) => f.where);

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
		'src/tsconfig.json',
		'.gitattributes',
		'src/lib/.gitattributes',
		'src/lib/package.json',
		'vite.config.js',
		'svelte.config.js',
		'playwright.config.mjs',
		'package.yaml',
		'.env.test'
	])('refuses the rule file %s, new or changed', (path) => {
		expect(wheres([{ status: 'A', path }])).toEqual([path]);
		expect(wheres(changed(path))).toEqual([path]);
	});

	describe('a new file beside locked test support', () => {
		const LOCKED = [
			'src/lib/testing/clock.ts',
			'src/lib/testing/index.ts',
			'src/lib/fixtures/people.json',
			'src/lib/plain.ts'
		];
		const added = (path: string) =>
			lockFailures([{ status: 'A', path }], [], false, LOCKED).map((f) => f.where);

		it.each([
			'src/lib/testing/clock.tsx',
			'src/lib/testing/clock.js',
			'src/lib/testing/clock.mts',
			'src/lib/testing/clock/index.ts',
			'src/lib/testing.ts',
			'src/lib/fixtures/people.ts'
		])('refuses %s, which an import could find instead', (path) => {
			expect(added(path)).toEqual([path]);
		});

		it.each([
			'src/lib/testing/clocks.ts',
			'src/lib/testing/clock.test.ts',
			'src/lib/testing/clock.md',
			'src/lib/other/clock.ts',
			'src/lib/plain.tsx'
		])('allows %s', (path) => {
			expect(added(path)).toEqual([]);
		});
	});

	it('refuses package.json only for what steers the tools', () => {
		expect(lockFailures(changed('package.json'), [], false, [])).toEqual([]);
		expect(lockFailures(changed('package.json'), [], true, [])[0]?.where).toBe('package.json');
	});

	const written = (path: string, ...lines: string[]) =>
		lockFailures(
			[],
			[{ path, text: lines.join('\n'), lines: lines.map((_, i) => i + 1) }],
			false,
			[]
		).map((f) => f.where);

	it.each([
		'// eslint-disable-next-line no-any',
		'// @ts-ignore',
		'// @ts-expect-error wrong',
		'// @ts-nocheck',
		'run(); // untested: the browser only',
		'/* eslint no-var: "off" */',
		'/*eslint no-var: 0*/',
		'// prettier-ignore'
	])('refuses the added line %s', (line) => {
		expect(written('src/lib/a.ts', 'const a = 1;', line)).toEqual(['src/lib/a.ts:2']);
	});

	it.each(['src/a.css', 'src/a.json', 'src/a.yaml', 'src/a.html', 'src/A.svelte'])(
		'refuses prettier-ignore in %s',
		(path) => {
			expect(written(path, 'a', 'prettier-ignore')).toEqual([`${path}:2`]);
		}
	);

	it('leaves a comment that only speaks of eslint, and documents, alone', () => {
		expect(written('src/a.ts', '// eslint finds this', '/* eslintrc */')).toEqual([]);
		expect(written('docs/dev/x.md', 'prettier-ignore', 'eslint-disable')).toEqual([]);
	});

	it('does not blame the line after an old config comment', () => {
		const text = '/* eslint\nno-var: 0 */';

		expect(lockFailures([], [{ path: 'src/a.ts', text, lines: [2] }], false, [])).toEqual([]);
	});

	it('refuses a config comment that begins on the line before', () => {
		expect(written('src/a.ts', 'run();', '/*', 'eslint no-var: 0 */')).toEqual(['src/a.ts:2']);
	});

	it.each([
		"test['skip']('x', () => {});",
		'it["only"]("x", () => {});',
		'describe[`todo`]("x");',
		"test.concurrent['skip']('x', () => {});",
		"test['concurrent'].skip('x', () => {});",
		"it?.skip('x', () => {});"
	])('refuses the bracketed or optional %s', (line) => {
		expect(written('src/lib/new.test.ts', line)).toEqual(['src/lib/new.test.ts:1']);
	});

	it('refuses a switch over two lines when either line is added', () => {
		const text = "run();\nit\n\t.skip('x', () => {});\nrun();";
		const at = (...lines: number[]) =>
			lockFailures([], [{ path: 'src/a.test.ts', text, lines }], false, []).map((f) => f.where);

		expect(at(1, 2, 3, 4)).toEqual(['src/a.test.ts:2']);
		expect(at(3)).toEqual(['src/a.test.ts:3']);
		expect(at(1, 4)).toEqual([]);
	});

	it('names a line once, and every line that has one', () => {
		const twice = 'it.skip("x"); it.only("y"); // @ts-ignore';
		expect(written('src/a.test.ts', twice, '', 'xit("z");')).toEqual([
			'src/a.test.ts:1',
			'src/a.test.ts:3'
		]);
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
		expect(written('src/lib/a.test.ts', "it('reads it. only then', f);", "row['only'];")).toEqual(
			[]
		);
	});

	it('judges added lines, not the old ones around them', () => {
		const text = '// @ts-ignore\nconst a = 1;';

		expect(lockFailures([], [{ path: 'src/a.ts', text, lines: [2] }], false, [])).toEqual([]);
	});
});

describe('lockStep', () => {
	it('is red for any breach and green for none', () => {
		expect(lockStep(lockFailures(changed('src/a.test.ts'), [], false, [])).state).toBe('red');
		expect(lockStep([]).state).toBe('ok');
	});
});
