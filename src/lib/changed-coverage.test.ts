import { describe, expect, it } from 'bun:test';
import { addedLines, parseLcov, untestedProblems, type ChangedFile } from './changed-coverage';

const LOADED = 'src/lib/when/day.ts';

/** A changed file whose lines are all new. */
const changed = (path: string, ...lines: string[]): ChangedFile => ({
	path,
	text: lines.join('\n'),
	lines: lines.map((_, i) => i + 1)
});

const hits = (path: string, entries: Record<number, number>) =>
	new Map([[path, new Map(Object.entries(entries).map(([n, h]) => [Number(n), h]))]]);

const HINT = 'add a test that fails without them, or mark them `// untested: <reason>`';
const unrun = (path: string, lines: string) =>
	`${path}: no unit test runs changed line ${lines}; ${HINT} (docs/dev/08 §8.4).`;

describe('untestedProblems', () => {
	const file = changed(LOADED, 'const a = 1;', 'const b = 2;');

	it('fails a changed line no test ran', () => {
		expect(untestedProblems([file], hits(LOADED, { 1: 4, 2: 0 }))).toEqual([unrun(LOADED, '2')]);
	});

	it('passes changed lines a test ran', () => {
		expect(untestedProblems([file], hits(LOADED, { 1: 1, 2: 1 }))).toEqual([]);
	});

	it('leaves a line the change did not touch alone', () => {
		const touched = { ...file, lines: [1] };
		expect(untestedProblems([touched], hits(LOADED, { 1: 1, 2: 0 }))).toEqual([]);
	});

	it('names runs of lines as ranges, in numeric order', () => {
		const long = changed(LOADED, ...Array.from({ length: 12 }, (_, i) => `step(${i});`));
		const lcov = hits(LOADED, { 2: 0, 3: 1, 9: 0, 10: 0, 11: 0 });
		expect(untestedProblems([long], lcov)).toEqual([unrun(LOADED, '2, 9-11')]);
	});

	it('skips blank, comment and bracket lines the report counts', () => {
		const noise = changed(LOADED, '', '// why', '/** doc', ' * more', ' */', '});', '] );');
		const lcov = hits(LOADED, { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 });
		expect(untestedProblems([noise], lcov)).toEqual([]);
	});

	it('fails a source file no unit test loads', () => {
		expect(untestedProblems([file], new Map())).toEqual([unrun(LOADED, '1-2')]);
	});

	it('passes a file that holds only types', () => {
		const types = changed(
			'src/lib/when/types.ts',
			"import type { A } from './a';",
			'export interface B {',
			'\ta: A;',
			'}'
		);
		expect(untestedProblems([types], new Map())).toEqual([]);
	});

	it.each([
		'src/routes/(app)/+page.server.ts',
		'src/hooks.server.ts',
		'src/lib/ui/toast.svelte.ts',
		'src/lib/graph/cytoscape/render.ts',
		'src/service-worker/reachability.ts'
	])('passes the thin edge %s while no unit test loads it', (path) => {
		expect(untestedProblems([changed(path, 'run();')], new Map())).toEqual([]);
	});

	it('holds a thin edge to its tests once one loads it', () => {
		const path = 'src/routes/(app)/+page.server.ts';
		expect(untestedProblems([changed(path, 'run();')], hits(path, { 1: 0 }))).toEqual([
			unrun(path, '1')
		]);
	});

	it.each([
		'src/lib/when/day.test.ts',
		'src/lib/server/testing/route.ts',
		'src/lib/i18n/messages/en/day.ts',
		'src/app.d.ts',
		'src/lib/components/Day.svelte',
		'scripts/day.ts'
	])('does not judge %s', (path) => {
		expect(untestedProblems([changed(path, 'run();')], new Map())).toEqual([]);
	});

	it('takes a reasoned mark for the lines below it, up to the next tested line', () => {
		const marked = changed(
			LOADED,
			'// untested: needs a real browser',
			'open();',
			'// then',
			'close();',
			'count();',
			'leak();'
		);
		const lcov = hits(LOADED, { 2: 0, 4: 0, 5: 1, 6: 0 });
		expect(untestedProblems([marked], lcov)).toEqual([unrun(LOADED, '6')]);
	});

	it('ends a mark at a blank line, so it cannot excuse a whole file', () => {
		const marked = changed(LOADED, '// untested: needs a real browser', 'open();', '', 'close();');
		expect(untestedProblems([marked], new Map())).toEqual([unrun(LOADED, '4')]);
	});

	it('takes a mark at the end of the line itself', () => {
		const marked = changed(LOADED, 'open(); // untested: needs a real browser');
		expect(untestedProblems([marked], hits(LOADED, { 1: 0 }))).toEqual([]);
	});

	it('honours a mark the change did not add', () => {
		const marked = {
			...changed(LOADED, '// untested: needs a real browser', 'open();'),
			lines: [2]
		};
		expect(untestedProblems([marked], hits(LOADED, { 2: 0 }))).toEqual([]);
	});

	it('refuses a mark without a reason', () => {
		const marked = changed(LOADED, '// untested:', 'open();');
		expect(untestedProblems([marked], hits(LOADED, { 2: 0 }))).toEqual([unrun(LOADED, '2')]);
	});
});

describe('parseLcov', () => {
	it('reads the hit count of each line of each file', () => {
		const lcov = 'TN:\nSF:src/a.ts\nDA:1,0\nDA:12,7\nend_of_record\nSF:src/b.ts\nend_of_record\n';
		expect(parseLcov(lcov)).toEqual(
			new Map([
				[
					'src/a.ts',
					new Map([
						[1, 0],
						[12, 7]
					])
				],
				['src/b.ts', new Map()]
			])
		);
	});

	it('fails loud on a report without a file', () => {
		expect(() => parseLcov('')).toThrow('the coverage report names no file');
	});
});

describe('addedLines', () => {
	const diff = [
		'diff --git a/src/a.ts b/src/a.ts',
		'--- a/src/a.ts',
		'+++ b/src/a.ts',
		'@@ -1 +1,2 @@',
		'+x',
		'+y',
		'@@ -9,2 +9,0 @@',
		'-z',
		'@@ -20 +20 @@',
		'+w'
	].join('\n');

	it('lists the new lines and skips a pure deletion', () => {
		expect(addedLines(diff)).toEqual(new Map([['src/a.ts', [1, 2, 20]]]));
	});
});
