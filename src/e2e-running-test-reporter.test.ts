import { describe, expect, it } from 'bun:test';
import { join } from 'node:path';
import type { FullResult } from '@playwright/test/reporter';
import RunningTestReporter from '../e2e/running-test-reporter';

// What a shard says when it hits its time limit (docs/dev/08 §8.4).
const testCase = (title: string, line: number) => ({
	location: { file: join(process.cwd(), 'e2e/gifts.spec.ts'), line, column: 1 },
	titlePath: () => ['', 'chromium', 'gifts.spec.ts', title]
});
const attempt = () => ({});
const step = (title: string, line?: number) => ({
	title,
	...(line && { location: { file: join(process.cwd(), 'e2e/app.ts'), line, column: 1 } })
});
const ended = (status: FullResult['status']) => ({ status });

function reporter() {
	const lines: string[] = [];
	return { lines, reports: new RunningTestReporter({ print: (line) => lines.push(line) }) };
}

describe('the running-test reporter', () => {
	it('names the test the time limit cut off and its innermost open step', () => {
		const { lines, reports } = reporter();
		const [done, doneResult] = [testCase('finished', 3), attempt()];
		reports.onTestBegin(done, doneResult);
		reports.onTestEnd(done, doneResult);
		const [hung, result] = [testCase('gives 100%, twice: a gift', 12), attempt()];
		const [outer, closed, inner] = [step('Fill the form'), step('Click Add'), step('Click', 40)];
		reports.onTestBegin(hung, result);
		reports.onStepBegin(hung, result, outer);
		reports.onStepBegin(hung, result, closed);
		reports.onStepEnd(hung, result, closed);
		reports.onStepBegin(hung, result, inner);
		reports.onEnd(ended('timedout'));
		expect(lines).toEqual([
			'::error file=e2e/gifts.spec.ts,line=12,title=Still running at the time limit::chromium › gifts.spec.ts › gives 100%25, twice: a gift%0Ain step: Click (e2e/app.ts:40)'
		]);
	});

	it('names a step without a source line by its title alone', () => {
		const { lines, reports } = reporter();
		const [hung, result] = [testCase('hangs', 7), attempt()];
		reports.onTestBegin(hung, result);
		reports.onStepBegin(hung, result, step('After Hooks'));
		reports.onEnd(ended('timedout'));
		expect(lines).toEqual([
			'::error file=e2e/gifts.spec.ts,line=7,title=Still running at the time limit::chromium › gifts.spec.ts › hangs%0Ain step: After Hooks'
		]);
	});

	it('says so when the test hung outside any step', () => {
		const { lines, reports } = reporter();
		const [hung, result, closed] = [testCase('hangs', 7), attempt(), step('Click Add')];
		reports.onTestBegin(hung, result);
		reports.onStepBegin(hung, result, closed);
		reports.onStepEnd(hung, result, closed);
		reports.onEnd(ended('timedout'));
		expect(lines).toEqual([
			'::error file=e2e/gifts.spec.ts,line=7,title=Still running at the time limit::chromium › gifts.spec.ts › hangs%0Ain no step'
		]);
	});

	it('names the last finished test when the run hung between two', () => {
		const { lines, reports } = reporter();
		const [first, firstResult] = [testCase('first', 3), attempt()];
		const [last, lastResult] = [testCase('last', 9), attempt()];
		reports.onTestBegin(first, firstResult);
		reports.onTestEnd(first, firstResult);
		reports.onTestBegin(last, lastResult);
		reports.onTestEnd(last, lastResult);
		reports.onEnd(ended('timedout'));
		expect(lines).toEqual([
			'::error title=No test was running at the time limit::last finished: chromium › gifts.spec.ts › last'
		]);
	});

	it('says that no test had started when the run hung before the first', () => {
		const { lines, reports } = reporter();
		reports.onEnd(ended('timedout'));
		expect(lines).toEqual([
			'::error title=No test was running at the time limit::no test had started'
		]);
	});

	it.each(['passed', 'failed', 'interrupted'] as const)('stays silent on a %s run', (status) => {
		const { lines, reports } = reporter();
		reports.onTestBegin(testCase('running', 3), attempt());
		reports.onEnd(ended(status));
		expect(lines).toEqual([]);
	});
});
