// What `bun run verify:changed` checks and says (docs/dev/08 §8.4.3); scripts/quick-check.ts runs the tools.

import type { ChangedFile } from './changed-coverage';

export interface Change {
	/** git's letter: A, M, D or T. */
	readonly status: string;
	readonly path: string;
}

export interface Plan {
	readonly format: readonly string[];
	readonly lint: readonly string[];
	readonly types: boolean;
	/** The whole unit suite instead of the affected tests and the guards. */
	readonly suite: boolean;
}

export interface Ran {
	/** null when a signal ended it. */
	readonly code: number | null;
	readonly out: string;
	readonly stdout: string;
	/** Why it has no usable result: a signal, the time limit, a missing tool. */
	readonly broke?: string;
}

export interface Failure {
	readonly where: string;
	readonly text: string;
	readonly alone: string;
}

export interface Step {
	readonly name: string;
	readonly state: 'ok' | 'red' | 'crashed';
	readonly failures: readonly Failure[];
	readonly count?: number | undefined;
	readonly why?: string;
}

/** Reads `git diff --name-status --no-renames -z`. */
export function parseNameStatus(out: string): Change[] {
	const fields = out.split('\0').filter(Boolean);
	return Array.from({ length: fields.length / 2 }, (_, i) => ({
		status: fields[2 * i] ?? '',
		path: fields[2 * i + 1] ?? ''
	}));
}

const CODE = /\.(?:[cm]?[jt]s|svelte)$/;
const FORMATTED = /\.(?:[cm]?[jt]s|svelte|css|json|ya?ml|html)$|^\.prettierrc$/;
const TYPED = /\.(?:[jt]s|svelte|json)$/;
const FORMAT_RULES = /^(?:\.prettierrc|\.prettierignore|bun\.lock)$/;
const LINT_RULES =
	/^(?:eslint\.config\.js|eslint-rules\/.*|long-files\.json|comment-style-files\.json|bun\.lock)$/;
// Read at run time or loaded before every test, so `bun test --changed` finds no test for them.
const READ_BY_ALL =
	/^(?:drizzle\/.*|bun\.lock|package\.json|bunfig\.toml|tsconfig[^/]*\.json|src\/.*-preload\.ts)$/;

export function planFor(changes: readonly Change[]): Plan {
	const present = changes.filter((c) => c.status !== 'D').map((c) => c.path);
	const touches = (pattern: RegExp) => changes.some((c) => pattern.test(c.path));
	return {
		format: touches(FORMAT_RULES) ? ['.'] : present.filter((path) => FORMATTED.test(path)),
		lint: touches(LINT_RULES) ? ['.'] : present.filter((path) => CODE.test(path)),
		types: touches(TYPED),
		suite: changes.some(
			({ status, path }) =>
				READ_BY_ALL.test(path) ||
				(status === 'D' && CODE.test(path)) ||
				(path.startsWith('src/') && !CODE.test(path) && !path.endsWith('.md'))
		)
	};
}

export const quote = (path: string) => `'${path.replaceAll("'", `'\\''`)}'`;

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();
export function crashed(name: string, ran: Ran): Step {
	const said = oneLine(ran.out).slice(-300) || 'no output';
	const why = ran.broke ?? (ran.code === 0 ? 'no result' : `exit ${ran.code}`);
	return { name, state: 'crashed', failures: [], why: `${why}: ${said}` };
}

/** Green needs exit 0 and proof that the tool did its work; red needs a finding; the rest is a crash. */
function verdict(
	name: string,
	ran: Ran,
	proven: boolean,
	failures: readonly Failure[],
	count?: number
): Step {
	if (ran.code === 0 && proven) return { name, state: 'ok', failures: [], count };
	return ran.code && failures.length > 0 ? { name, state: 'red', failures } : crashed(name, ran);
}

export function formatStep(ran: Ran): Step {
	const failures = [...ran.out.matchAll(/^\[(warn|error)\] (.+?)(?:: (\w*Error: .*))?$/gm)]
		.filter(([, kind, , error]) => (kind === 'error' ? error : true))
		.filter(([, , path]) => !path?.startsWith('Code style issues'))
		.map(([, , path = '', error]) => ({
			where: path,
			text: error ?? 'not formatted',
			alone: `bunx prettier --write ${quote(path)}`
		}));
	return verdict('format', ran, ran.out.includes('All matched files use'), failures);
}

interface LintResult {
	filePath: string;
	/** Severity 2 is an error; warnings do not fail the lint. */
	messages: { severity: number; line?: number; message: string; ruleId: string | null }[];
}

function lintResults(json: string): LintResult[] | null {
	try {
		return JSON.parse(json);
	} catch {
		return null;
	}
}

export function lintStep(ran: Ran, root: string): Step {
	const results = lintResults(ran.stdout);
	const failures = (results ?? []).flatMap(({ filePath, messages }) => {
		const path = filePath.replace(`${root}/`, '');
		const errors = messages.filter(({ severity }) => severity === 2);
		return errors.map(({ line, message, ruleId }) => ({
			where: `${path}:${line ?? 1}`,
			text: `${oneLine(message)} (${ruleId ?? 'parser'})`,
			alone: `bunx eslint --quiet ${quote(path)}`
		}));
	});
	return verdict('lint', ran, results !== null, failures, results?.length);
}

export function typesStep(ran: Ran): Step {
	const failures = [...ran.out.matchAll(/^\d+ ERROR "([^"]+)" (\d+):\d+ (".*")$/gm)].map(
		([, path, line, text = '""']) => ({
			where: `${path}:${line}`,
			text: oneLine(JSON.parse(text)),
			alone: 'bun run check'
		})
	);
	return ran.out.includes(' COMPLETED ')
		? verdict('types', ran, true, failures)
		: crashed('types', ran);
}

const SHRINK = 'the baseline must shrink';

export function strictStep(ran: Ran): Step {
	const failures = [
		...ran.out.matchAll(/^(regression|stale) +(.+): (\d+ errors, baseline \d+)$/gm)
	].map(([, kind, path = '', counts = '']) =>
		kind === 'stale'
			? { where: path, text: `${counts}: ${SHRINK}`, alone: 'bun run types:ratchet --update' }
			: {
					where: path,
					text: counts,
					alone: `bunx svelte-check --tsconfig ./tsconfig.strict.json --output machine | grep -F ${quote(path)}`
				}
	);
	return verdict('strict', ran, true, failures);
}

const HEADER = /^(\S.*\.test\.ts):$/;

// One failure ends with a `(fail)` line, or with the second rule under an error outside any test.
const FAILED = /^\(fail\) (.*?)(?: \[[\d.]+m?s\])?$/;
const UNHANDLED = /^# Unhandled error/;
const RULE = /^-{5,}$/;

function testFailures(out: string, root: string): Failure[] {
	const failures: Failure[] = [];
	let file = '';
	let block: string[] = [];
	for (const line of out.replaceAll(`${root}/`, '').split('\n')) {
		const header = HEADER.exec(line)?.[1];
		if (header !== undefined || UNHANDLED.test(line)) block = [];
		file = header ?? file;
		block.push(line);
		const name = FAILED.exec(line)?.[1];
		const isOutside = UNHANDLED.test(block[0] ?? '') && RULE.test(line) && block.length > 2;
		if (name === undefined && !isOutside) continue;
		const text = block.join('\n');
		const said = /^error: ([^]*?)(?=\n\s+at |\n-{5,}|\n\(fail\))/m.exec(text)?.[1];
		// The header can be another file's: `bun test --parallel` mixes them up under load.
		const at = [...text.matchAll(/^\s+at (?:.* \()?(\S.*\.test\.ts):(\d+):\d+\)?$/gm)].at(-1);
		const path = at?.[1] ?? / from '([^']+\.test\.ts)'/.exec(text)?.[1] ?? file;
		failures.push({
			where: at ? `${path}:${at[2]}` : path,
			text: (name === undefined ? '' : `"${name}": `) + oneLine(said ?? 'failed'),
			alone: `bun test ${quote(`./${path}`)}`
		});
		block = [];
	}
	return failures;
}

export function bunTestStep(name: string, ran: Ran, root: string): Step {
	const count = Number(/^Ran (\d+) tests? across/m.exec(ran.out)?.[1] ?? -1);
	const failures = count < 0 ? [] : testFailures(ran.out, root);
	return verdict(name, ran, name === 'affected' ? count >= 0 : count > 0, failures, count);
}

/** Reads the problems of `untestedProblems`. */
export function coverageStep(problems: readonly string[], locked: boolean): Step {
	const failures = problems.map((problem) => {
		const [, path, text = problem, line] = /^(.+?): (.* line (\d+).*)$/.exec(problem) ?? [];
		return {
			where: `${path}:${line}`,
			text: locked ? text.replace(/, or mark them `[^`]*`/, '') : text,
			alone: 'bun run test:coverage && bun run coverage:changed'
		};
	});
	return { name: 'coverage', state: failures.length > 0 ? 'red' : 'ok', failures };
}

const TEST = /\.(?:test|spec)\.[jt]s$/;
// A config file also counts below a folder, where it overrules the one at the root.
const RULES =
	/^(?:eslint-rules|scripts|\.claude|\.github)\/|^(?:types-baseline|long-files|comment-style-files)\.json$|(?:^|\/)(?:CLAUDE\.md|AGENTS\.md|(?:eslint|prettier)\.config\.[^/]*|tsconfig[^/]*\.json|bunfig\.toml|\.prettierrc[^/]*|\.prettierignore|\.editorconfig|\.gitignore)$/;
// Not tests, but they decide what a test or this check says.
const TEST_SUPPORT =
	/^src\/lib\/(?:quick-check|pr-check|changed-coverage|types-ratchet|spec-coverage|ci-reuse)[^/]*\.ts$|\/testing\/|fixtures?\b|-(?:preload|testing)\.ts$|\/(?:test|fake)-[^/]*\.ts$|^src\/lib\/design\/css-tokens\.ts$|^e2e\/|^(?:vite|playwright)\.config\.ts$/;
const SILENCED = /eslint-disable|@ts-(?:ignore|expect-error|nocheck)|\/\/\s*untested:/;
const SWITCHED_OFF =
	/\b(?:test|it|describe)(?:\.\w+)*\.(?:skip|only|todo|skipIf|todoIf|if|failing|fixme)\b|\bx(?:it|test|describe)\b/;

/** The breaches of the lock, from what differs from the locked commit (docs/dev/08 §8.4.3). */
export function lockFailures(
	changes: readonly Change[],
	written: readonly ChangedFile[],
	manifestChanged: boolean
): Failure[] {
	const breach = (where: string, text: string, path: string): Failure => ({
		where,
		text,
		alone: `git diff "$STELLA_LOCK_FROM" -- ${quote(path)}`
	});
	const files = changes.flatMap(({ status, path }) => {
		const isNew = status === 'A';
		if (isNew && TEST.test(path)) return [];
		if (RULES.test(path)) return [breach(path, 'a rule file is locked: put it back', path)];
		if (isNew || !(TEST.test(path) || TEST_SUPPORT.test(path))) return [];
		return [breach(path, 'a test or its support is locked: put it back, change the code', path)];
	});
	const lines = written
		.filter(({ path }) => CODE.test(path))
		.flatMap(({ path, text, lines: added }) => {
			const source = text.split('\n');
			return added
				.filter((number) => {
					const line = source[number - 1] ?? '';
					return SILENCED.test(line) || (TEST.test(path) && SWITCHED_OFF.test(line));
				})
				.map((number) =>
					breach(`${path}:${number}`, 'switches a check or a test off: fix the cause', path)
				);
		});
	const manifest = manifestChanged
		? [
				breach(
					'package.json',
					'all but its version and packages is locked: put it back',
					'package.json'
				)
			]
		: [];
	return [...files, ...manifest, ...lines];
}

export const lockStep = (failures: readonly Failure[]): Step => ({
	name: 'lock',
	state: failures.length > 0 ? 'red' : 'ok',
	failures
});

export interface Facts {
	/** The paths the branch and the working tree changed. */
	readonly diff: readonly string[];
	readonly locked: boolean;
	readonly unchecked: string;
	readonly log: string;
	readonly seconds: number;
}

// Their findings follow from the own change wherever they show up.
const OWN_STEPS = new Set(['lock', 'affected', 'suite']);
const PER_STEP = 5;
const MAX_LINES = 40;
const MAX_CHARS = 6000;
const MAX_TEXT = 400;

/** Drops lines from the end until the text fits beside `last`, and says so. */
function fit(lines: readonly string[], last: string): string {
	const cut = '... output cut here';
	const kept = [...lines];
	const size = () => [...kept, cut, last].join('\n').length;
	while (kept.length > MAX_LINES - 2 || size() > MAX_CHARS) kept.pop();
	return [...kept, ...(kept.length < lines.length ? [cut] : []), last].join('\n');
}

export function render(steps: readonly Step[], facts: Facts): string {
	const reds = steps.filter((step) => step.state === 'red');
	const broken = steps.filter((step) => step.state === 'crashed');
	const names = broken.map((step) => step.name).join(', ');
	const unchecked = `NOT checked: ${facts.unchecked}.`;
	if (reds.length + broken.length === 0) {
		const done = steps.map(({ name, count }) => (count === undefined ? name : `${name}(${count})`));
		const files = `${facts.diff.length} changed file${facts.diff.length === 1 ? '' : 's'}`;
		return `quick check GREEN: ${files}, ${done.join(' ')}, ${facts.seconds} s. ${unchecked}`;
	}
	const lines = [
		reds.length > 0
			? `quick check RED: ${reds.length} of ${steps.length} steps failed${names && `, NOT FINISHED: ${names}`}`
			: `quick check NOT FINISHED, this is not green: ${names}`
	];
	const isForeign = ({ name }: Step, { where }: Failure) =>
		!OWN_STEPS.has(name) && !facts.diff.includes(where.replace(/:\d+$/, ''));
	for (const step of reds) {
		step.failures.slice(0, PER_STEP).forEach((failure, i, shown) => {
			const mark = isForeign(step, failure) ? ' (not in your diff)' : '';
			const text = failure.text.slice(0, MAX_TEXT);
			lines.push(`${step.name}  ${failure.where}${mark}  ${text}`);
			if (failure.alone !== shown[i + 1]?.alone) lines.push(`  alone: ${failure.alone}`);
		});
		const more = step.failures.length - PER_STEP;
		if (more > 0) lines.push(`... ${step.name}: ${more} more failures cut`);
	}
	for (const step of broken) lines.push(`${step.name}  ${step.why}`);
	if (broken.length > 0) {
		lines.push('  the tool failed, not your code; try: bun install --frozen-lockfile');
	}
	const hints: string[] = [];
	if (reds.some((step) => step.failures.some((failure) => isForeign(step, failure)))) {
		hints.push(
			'Not in your diff: your change may still cause it. If not, end with `BLOCKED: red before my change`.'
		);
	}
	const shrinks = /must shrink|\bstale\b|(?:type-assertions|long-files|comment-style)\.test\.ts/;
	if (facts.locked && reds.some((s) => s.failures.some((f) => shrinks.test(f.where + f.text)))) {
		hints.push(
			'Baselines are locked: if one only has to get smaller, end with `BLOCKED: baseline must shrink`.'
		);
	}
	return fit(lines, [...hints, `${unchecked} Full output: ${facts.log}`].join('\n'));
}

export function exitCodeOf(steps: readonly Step[]): number {
	if (steps.some((step) => step.state === 'red')) return 1;
	return steps.some((step) => step.state === 'crashed') ? 2 : 0;
}
