// Which changed source lines no unit test runs (docs/dev/08 §8.4).

import { isSource } from './pr-check';

export interface ChangedFile {
	readonly path: string;
	readonly text: string;
	/** New-side line numbers the change wrote. */
	readonly lines: readonly number[];
}

export type Coverage = ReadonlyMap<string, ReadonlyMap<number, number>>;

// Judged only once a unit test loads the file.
const THIN_EDGE =
	/^src\/routes\/|^src\/hooks[^/]*\.ts$|\.svelte\.ts$|^src\/lib\/graph\/cytoscape\/|^src\/service-worker\//;
const NO_BEHAVIOUR = /^(?:\/\/.*|\/\*.*|\*.*|[\s{}()[\];,]*)$/;
const MARK = /\/\/\s*untested:[ \t]*\S/;

export function parseLcov(report: string): Coverage {
	const files = new Map<string, Map<number, number>>();
	let lines: Map<number, number> | undefined;
	for (const line of report.split('\n')) {
		if (line.startsWith('SF:')) files.set(line.slice(3), (lines = new Map()));
		const data = /^DA:(\d+),(\d+)/.exec(line);
		if (data) lines?.set(Number(data[1]), Number(data[2]));
	}
	if (files.size === 0) throw new Error('changed-coverage: the coverage report names no file');
	return files;
}

/** New-side line numbers per file of `git diff -U0`. */
export function addedLines(diff: string): Map<string, number[]> {
	const files = new Map<string, number[]>();
	let lines: number[] | undefined;
	for (const line of diff.split('\n')) {
		if (line.startsWith('+++ b/')) {
			files.set(line.slice('+++ b/'.length).replace(/\t$/, ''), (lines = []));
		}
		const hunk = /^@@ -\S+ \+(\d+)(?:,(\d+))? @@/.exec(line);
		if (!hunk) continue;
		for (let i = 0; i < Number(hunk[2] ?? 1); i++) lines?.push(Number(hunk[1]) + i);
	}
	return files;
}

const emits = (text: string) =>
	new Bun.Transpiler({ loader: 'ts' }).transformSync(text).trim() !== '';

function unrunLines(file: ChangedFile, hits: ReadonlyMap<number, number> | undefined): number[] {
	if (!hits && (THIN_EDGE.test(file.path) || !emits(file.text))) return [];
	const changed = new Set(file.lines);
	const unrun: number[] = [];
	let marked = false;
	file.text.split('\n').forEach((source, index) => {
		const number = index + 1;
		const code = source.trim();
		if (MARK.test(code)) marked = true;
		if (code === '') marked = false;
		if (NO_BEHAVIOUR.test(code)) return;
		// Without a report for the file, every changed line counts as not run.
		const ran = hits ? hits.get(number) !== 0 : !changed.has(number);
		if (ran) marked = MARK.test(code);
		else if (changed.has(number) && !marked) unrun.push(number);
	});
	return unrun;
}

function ranges(lines: readonly number[]): string {
	const spans: [number, number][] = [];
	for (const line of lines) {
		const last = spans.at(-1);
		if (last && line === last[1] + 1) last[1] = line;
		else spans.push([line, line]);
	}
	return spans.map(([from, to]) => (from === to ? `${from}` : `${from}-${to}`)).join(', ');
}

export function untestedProblems(files: readonly ChangedFile[], coverage: Coverage): string[] {
	return files
		.filter((file) => isSource(file.path))
		.flatMap((file) => {
			const unrun = unrunLines(file, coverage.get(file.path));
			if (unrun.length === 0) return [];
			return `${file.path}: no unit test runs changed line ${ranges(unrun)}; add a test that fails without them, or mark them \`// untested: <reason>\` (docs/dev/08 §8.4).`;
		});
}
