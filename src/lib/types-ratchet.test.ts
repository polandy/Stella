import { describe, expect, it } from 'bun:test';
import { compareToBaseline, countErrors } from './types-ratchet';

describe('countErrors', () => {
	it('counts ERROR lines per file and ignores the rest', () => {
		const output = [
			'1796 START "/repo"',
			'1796 ERROR "src/a.ts" 4:2 "\'x\' is possibly \'undefined\'."',
			'1796 ERROR "src/a.ts" 9:1 "Type \'undefined\' is not assignable."',
			'1796 ERROR "src/b.svelte" 1:1 "bad"',
			'1796 WARNING "src/c.ts" 1:1 "warn"',
			'1796 COMPLETED 3 FILES 3 ERRORS 1 WARNINGS 2 FILES_WITH_PROBLEMS'
		].join('\n');
		expect(countErrors(output)).toEqual({ 'src/a.ts': 2, 'src/b.svelte': 1 });
	});

	it('is empty for a clean run', () => {
		expect(
			countErrors('1 START "/repo"\n2 COMPLETED 5 FILES 0 ERRORS 0 WARNINGS 0 FILES_WITH_PROBLEMS')
		).toEqual({});
	});
});

describe('compareToBaseline', () => {
	it('passes when nothing changed', () => {
		expect(compareToBaseline({ 'a.ts': 2 }, { 'a.ts': 2 })).toEqual({ regressions: [], stale: [] });
	});

	it('reports a file with more errors than recorded', () => {
		expect(compareToBaseline({ 'a.ts': 2 }, { 'a.ts': 3 })).toEqual({
			regressions: ['a.ts: 3 errors, baseline 2'],
			stale: []
		});
	});

	it('reports a new file with errors as a regression against zero', () => {
		expect(compareToBaseline({}, { 'new.ts': 1 })).toEqual({
			regressions: ['new.ts: 1 errors, baseline 0'],
			stale: []
		});
	});

	it('reports a fixed or reduced file as stale so the baseline shrinks', () => {
		expect(compareToBaseline({ 'a.ts': 3, 'b.ts': 1 }, { 'a.ts': 2 })).toEqual({
			regressions: [],
			stale: ['a.ts: 2 errors, baseline 3', 'b.ts: 0 errors, baseline 1']
		});
	});

	it('compares 10 and 9 as numbers', () => {
		expect(compareToBaseline({ 'a.ts': 9 }, { 'a.ts': 10 }).regressions).toHaveLength(1);
	});
});
