import { relative } from 'node:path';
import type {
	FullResult,
	Reporter,
	TestCase,
	TestResult,
	TestStep
} from '@playwright/test/reporter';

// Names the test that `--global-timeout` cut off (docs/dev/08 §8.4): Playwright itself counts it among those that "did not run".

type NamedTest = Pick<TestCase, 'location' | 'titlePath'>;
type NamedStep = Pick<TestStep, 'title' | 'location'>;
/** Told apart by identity only. */
type Attempt = Partial<TestResult>;

const nameOf = (test: NamedTest) => test.titlePath().filter(Boolean).join(' › ');

const pathOf = (file: string) => relative(process.cwd(), file);
const placeOf = ({ title, location }: NamedStep) =>
	location ? `${title} (${pathOf(location.file)}:${location.line})` : title;

/** The text of a GitHub workflow command, which ends at the first line break. */
const escapeData = (text: string) =>
	text.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');

export default class RunningTestReporter implements Reporter {
	readonly #print: (line: string) => void;
	readonly #running = new Map<Attempt, { test: NamedTest; openSteps: Set<NamedStep> }>();
	#lastFinished: NamedTest | undefined;

	constructor({ print = console.log }: { print?: (line: string) => void } = {}) {
		this.#print = print;
	}

	onTestBegin(test: NamedTest, result: Attempt): void {
		this.#running.set(result, { test, openSteps: new Set() });
	}

	onStepBegin(_test: NamedTest, result: Attempt, step: NamedStep): void {
		this.#running.get(result)?.openSteps.add(step);
	}

	onStepEnd(_test: NamedTest, result: Attempt, step: NamedStep): void {
		this.#running.get(result)?.openSteps.delete(step);
	}

	onTestEnd(test: NamedTest, result: Attempt): void {
		this.#running.delete(result);
		this.#lastFinished = test;
	}

	onEnd({ status }: Pick<FullResult, 'status'>): void {
		if (status !== 'timedout') return;
		for (const { test, openSteps } of this.#running.values()) {
			const file = pathOf(test.location.file);
			const step = [...openSteps].at(-1);
			const where = step ? `in step: ${placeOf(step)}` : 'in no step';
			this.#print(
				`::error file=${file},line=${test.location.line},title=Still running at the time limit::${escapeData(`${nameOf(test)}\n${where}`)}`
			);
		}
		if (this.#running.size > 0) return;
		const last = this.#lastFinished;
		this.#print(
			`::error title=No test was running at the time limit::${last ? escapeData(`last finished: ${nameOf(last)}`) : 'no test had started'}`
		);
	}
}
