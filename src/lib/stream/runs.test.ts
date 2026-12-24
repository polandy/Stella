import { describe, expect, test } from 'bun:test';
import { foldDays, foldRuns, isRunOpen, toggleRun } from './runs';

const row = (kind: string, id: string, name = 'Me', mine = name === 'Me', actorId = name) => ({
	kind,
	id,
	mine,
	actor: { id: actorId, name }
});
const link = (id: string, name?: string) => row('relationship', id, name);
const added = (id: string, name?: string) => row('person', id, name);

/** What the day shows: a run as `run:id[its ids]`, a single row as its id. */
const shape = (rows: ReturnType<typeof foldRuns<ReturnType<typeof row>>>) =>
	rows.map((r) => ('items' in r ? `${r.id}[${r.items.map((i) => i.id).join(' ')}]` : r.id));

describe('foldRuns', () => {
	test('three relationship rows of one member on a day become one run', () => {
		const rows = [link('a'), link('b'), link('c')];
		expect<unknown>(foldRuns(rows)).toEqual([
			{
				kind: 'run',
				of: 'relationship',
				id: 'run:a',
				mine: true,
				actor: { id: 'Me', name: 'Me' },
				items: rows
			}
		]);
	});

	test('two stay single', () => {
		const rows = [link('a'), link('b')];
		expect(foldRuns(rows)).toEqual(rows);
	});

	test('rows of two members are two runs or stay single each by their own count', () => {
		const both = [link('a', 'Ann'), link('b', 'Ben'), link('c', 'Ann'), link('d', 'Ben')];
		expect(shape(foldRuns([...both, link('e', 'Ann'), link('f', 'Ben')]))).toEqual([
			'run:a[a c e]',
			'run:b[b d f]'
		]);
		expect(shape(foldRuns([...both, link('e', 'Ann')]))).toEqual(['run:a[a c e]', 'b', 'd']);
	});

	test('two other members of the same name do not share a run', () => {
		const alex = (id: string, actorId: string) => row('relationship', id, 'Alex', false, actorId);
		const two = [alex('a', 'u1'), alex('b', 'u2'), alex('c', 'u1'), alex('d', 'u2')];
		expect(shape(foldRuns(two))).toEqual(['a', 'b', 'c', 'd']);
		expect(shape(foldRuns([...two, alex('e', 'u1')]))).toEqual(['run:a[a c e]', 'b', 'd']);
	});

	test('a moment between them does not split the run', () => {
		const rows = [link('a'), row('moment', 'm'), link('b'), link('c')];
		expect(shape(foldRuns(rows))).toEqual(['run:a[a b c]', 'm']);
	});

	test('the run stands where its newest row stood', () => {
		const rows = [row('moment', 'm'), link('a'), row('notice', 'n'), link('b'), link('c')];
		expect(shape(foldRuns(rows))).toEqual(['m', 'run:a[a b c]', 'n']);
	});

	test('person rows fold separately from relationship rows', () => {
		const rows = [added('p'), link('a'), added('q'), link('b'), added('r'), link('c')];
		const folded = foldRuns(rows);
		expect(shape(folded)).toEqual(['run:p[p q r]', 'run:a[a b c]']);
		expect(folded.map((r) => ('of' in r ? r.of : r.kind))).toEqual(['person', 'relationship']);
	});

	test('other kinds are never folded', () => {
		const rows = ['moment', 'interaction', 'notice', 'circlePhoto'].flatMap((kind) =>
			['1', '2', '3'].map((n) => row(kind, kind + n))
		);
		expect(foldRuns(rows)).toEqual(rows);
	});

	test('an empty day stays empty', () => {
		expect(foldRuns([])).toEqual([]);
	});

	test("mine and another member's rows never share a run", () => {
		// The same display name on both sides: only `mine` tells them apart.
		const rows = [link('a'), link('b'), row('relationship', 'c', 'Me', false)];
		expect(shape(foldRuns(rows))).toEqual(['a', 'b', 'c']);
	});

	test('ten or more rows count with two digits (count 12)', () => {
		const rows = Array.from({ length: 12 }, (_, i) => link(String(i + 1)));
		const folded = foldRuns(rows);
		expect(folded).toHaveLength(1);
		expect(folded[0]).toMatchObject({ kind: 'run', items: rows });
	});
});

describe('foldDays', () => {
	test('rows of two days do not share a run', () => {
		const days = [
			{ label: 'Today', items: [link('a'), link('b')] },
			{ label: 'Yesterday', items: [link('c'), link('d')] }
		];
		expect(foldDays(days)).toEqual(days);
	});

	test('each day folds its own rows under its own heading', () => {
		const days = [
			{ label: 'Today', items: [link('a'), link('b'), link('c')] },
			{ label: 'Yesterday', items: [link('d'), link('e'), link('f')] }
		];
		expect(foldDays(days).map((day) => [day.label, ...shape(day.items)])).toEqual([
			['Today', 'run:a[a b c]'],
			['Yesterday', 'run:d[d e f]']
		]);
	});
});

describe('an unfolded run', () => {
	const runOf = (...ids: string[]) => {
		const [run] = foldRuns(ids.map((id) => link(id)));
		if (!run || !('items' in run)) throw new Error('not a run');
		return run;
	};
	const opened = () => {
		const open = new Map<string, string>();
		toggleRun(runOf('c', 'b', 'a'), open);
		return open;
	};

	test('is closed until toggled, and toggled closed again', () => {
		const run = runOf('c', 'b', 'a');
		const open = new Map<string, string>();
		expect(isRunOpen(run, open)).toBe(false);
		toggleRun(run, open);
		expect(isRunOpen(run, open)).toBe(true);
		toggleRun(run, open);
		expect(isRunOpen(run, open)).toBe(false);
	});

	test('stays open when a newer row joins it', () => {
		expect(isRunOpen(runOf('d', 'c', 'b', 'a'), opened())).toBe(true);
	});

	test('stays open when its newest row goes', () => {
		expect(isRunOpen(runOf('b', 'a', 'z'), opened())).toBe(true);
	});

	test('closes for good after rows joined it', () => {
		const open = opened();
		const grown = runOf('d', 'c', 'b', 'a');
		toggleRun(grown, open);
		expect(isRunOpen(grown, open)).toBe(false);
		expect(isRunOpen(runOf('c', 'b', 'a'), open)).toBe(false);
	});

	test('stays closed when a row that had left it comes back after hiding', () => {
		const open = opened();
		toggleRun(runOf('b', 'a', 'z'), open);
		expect(isRunOpen(runOf('c', 'b', 'a', 'z'), open)).toBe(false);
	});

	test('hiding it leaves another unfolded run open', () => {
		const open = opened();
		toggleRun(runOf('x', 'y', 'z'), open);
		toggleRun(runOf('c', 'b', 'a'), open);
		expect(isRunOpen(runOf('x', 'y', 'z'), open)).toBe(true);
	});

	test('leaves another run closed', () => {
		expect(isRunOpen(runOf('x', 'y', 'z'), opened())).toBe(false);
	});
});
