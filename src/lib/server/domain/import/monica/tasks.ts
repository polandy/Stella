import type { MonicaTask } from './monica-export';

// A to-do is one short line, so a task's description follows its title; a completed task is done on Monica's completion day, so it lands in Activity.

/** One line of text: every run of whitespace, line breaks included, a single space. */
const oneLine = (text: string | null): string => (text ?? '').replace(/\s+/g, ' ').trim();

/** The to-do's line — title, then description after a dash — or null when both are empty. */
export function taskLine(task: MonicaTask): string | null {
	const line = [oneLine(task.title), oneLine(task.description)]
		.filter((part) => part.length > 0)
		.join(' — ');
	return line.length > 0 ? line : null;
}

/** A Monica timestamp as epoch ms; a dump and a JSON export write it differently, both in UTC (Laravel's default). */
function momentOf(stamp: string | null): number | null {
	const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?)?/.exec(
		stamp ?? ''
	);
	if (!m) return null;
	const [, y, mo, d, h = '0', mi = '0', s = '0', ms = '0'] = m;
	const at = Date.UTC(+y!, +mo! - 1, +d!, +h, +mi, +s, +ms.padEnd(3, '0'));
	return Number.isNaN(at) ? null : at;
}

/** When a completed task was done; null while open. Without a completion stamp (nullable in Monica) it takes the last change, then creation, then the import. */
export function taskDone(task: MonicaTask, now: number): { doneAt: number; doneOn: string } | null {
	if (!task.completed) return null;
	const doneAt =
		momentOf(task.completedAt) ?? momentOf(task.updatedAt) ?? momentOf(task.createdAt) ?? now;
	return { doneAt, doneOn: new Date(doneAt).toISOString().slice(0, 10) };
}
