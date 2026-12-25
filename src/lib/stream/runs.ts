// Folds a day's runs of record changes into one row (docs/dev/02 §2.22.2).
import type { StreamDay } from './days.js';

const FOLDED_FROM = 3;

type Foldable = { kind: string; id: string; mine: boolean; actor: { id: string } };

/** The rows of one day that one member did to records of one kind. */
export interface StreamRun<T extends Foldable> {
	kind: 'run';
	of: 'relationship' | 'person';
	id: string;
	mine: boolean;
	actor: T['actor'];
	/** Newest first. */
	items: [T, ...T[]];
}

/** One day's rows with every run of `FOLDED_FROM` or more standing where its newest row stood. */
export function foldRuns<T extends Foldable>(items: readonly T[]): (T | StreamRun<T>)[] {
	const groups = new Map<string, StreamRun<T>>();
	const runOf = new Map<T, StreamRun<T>>();
	for (const item of items) {
		const of = item.kind;
		if (of !== 'relationship' && of !== 'person') continue;
		const key = JSON.stringify([of, item.mine, item.mine ? '' : item.actor.id]);
		let run = groups.get(key);
		if (!run) {
			const { mine, actor } = item;
			run = { kind: 'run', of, id: `run:${item.id}`, mine, actor, items: [item] };
			groups.set(key, run);
		} else run.items.push(item);
		runOf.set(item, run);
	}
	return items.flatMap((item): (T | StreamRun<T>)[] => {
		const run = runOf.get(item);
		if (!run || run.items.length < FOLDED_FROM) return [item];
		return run.items[0] === item ? [run] : [];
	});
}

/** Each day's rows folded on their own, so no run crosses a day. */
export function foldDays<T extends Foldable>(
	days: readonly StreamDay<T>[]
): StreamDay<T | StreamRun<T>>[] {
	return days.map((day) => ({ ...day, items: foldRuns(day.items) }));
}

// A run is remembered by its rows, as its newest row, and so its id, may change.
type RunRows = { id: string; items: readonly { id: string }[] };

/** Each remembered row, with the id its run had when it was unfolded. */
type OpenRows = Map<string, string>;

export function isRunOpen(run: RunRows, open: ReadonlyMap<string, string>): boolean {
	return run.items.some((item) => open.has(item.id));
}

export function toggleRun(run: RunRows, open: OpenRows): void {
	if (!isRunOpen(run, open)) {
		for (const { id } of run.items) open.set(id, run.id);
		return;
	}
	// Rows unfolded together are forgotten together, also one that is gone just now.
	const unfolded = new Set(run.items.map((item) => open.get(item.id)));
	for (const [id, group] of open) if (unfolded.has(group)) open.delete(id);
}
