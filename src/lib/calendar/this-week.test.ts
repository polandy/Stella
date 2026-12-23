import { describe, expect, it } from 'bun:test';
import { occasionTone, thisWeek, type AheadItem } from './this-week';

const todo = (key: string, days: number | null): AheadItem<string> => ({
	kind: 'todo',
	key,
	days,
	item: key
});
const date = (
	key: string,
	days: number | null,
	gift?: AheadItem<string>['gift']
): AheadItem<string> => ({ kind: 'date', key, days, ...(gift ? { gift } : {}), item: key });
const occasion = (
	key: string,
	days: number | null,
	counts: { ready: number; toBuy: number; nothing: number }
): AheadItem<string> => ({ kind: 'occasion', key, days, occasion: counts, item: key });
const outing = (key: string, days: number | null, asks?: boolean): AheadItem<string> => ({
	kind: 'outing',
	key,
	days,
	...(asks === undefined ? {} : { asks }),
	item: key
});
const keys = (rows: readonly { key: string }[]) => rows.map((row) => row.key);

describe('thisWeek', () => {
	it('an overdue to-do comes before one due today', () => {
		const { rows } = thisWeek([todo('today', 0), todo('late', -3)], 5);
		expect(keys(rows)).toEqual(['late', 'today']);
	});

	it('a to-do due in 8 days is not due this week', () => {
		const { rows, due } = thisWeek([todo('eight', 8)], 5);
		expect(rows).toEqual([]);
		expect(due).toBe(0);
	});

	it('a to-do without a day is never due and never next', () => {
		const result = thisWeek([todo('none', null)], 5);
		expect(result.rows).toEqual([]);
		expect(result.due).toBe(0);
		expect(result.next).toBeNull();
	});

	it('a birthday in 14 days is due, one in 15 days is next', () => {
		const { rows, due, next } = thisWeek([date('d14', 14), date('d15', 15)], 5);
		expect(keys(rows)).toEqual(['d14']);
		expect(due).toBe(1);
		expect(next?.key).toBe('d15');
	});

	it('on the same day a to-do stands before a date, a date before an occasion, an occasion before an outing', () => {
		const { rows } = thisWeek(
			[
				outing('outing', 0),
				occasion('occasion', 0, { ready: 1, toBuy: 0, nothing: 0 }),
				date('date', 0, 'ready'),
				todo('todo', 0)
			],
			5
		);
		expect(keys(rows)).toEqual(['todo', 'date', 'occasion', 'outing']);
	});

	it('items of one kind on one day keep their order', () => {
		const { rows } = thisWeek(
			[date('b', 3, 'ready'), date('a', 3, 'ready'), date('c', 3, 'ready')],
			5
		);
		expect(keys(rows)).toEqual(['b', 'a', 'c']);
	});

	it('the cap cuts the rows but not the count', () => {
		const items = [0, 1, 2, 3, 4, 5, 6].map((days) => todo(`t${days}`, days));
		const { rows, due } = thisWeek(items, 4);
		expect(rows).toHaveLength(4);
		expect(due).toBe(7);
	});

	it('two-digit days sort as numbers', () => {
		const { rows } = thisWeek([date('ten', 10, 'ready'), date('two', 2, 'ready')], 5);
		expect(keys(rows)).toEqual(['two', 'ten']);
	});

	it('a passed outing that asks is due, a passed outing that does not ask is not', () => {
		const { rows, due, next } = thisWeek([outing('asks', -2, true), outing('quiet', -2, false)], 5);
		expect(keys(rows)).toEqual(['asks']);
		expect(due).toBe(1);
		expect(next).toBeNull();
	});

	it('nothing due: rows are empty and next is the nearest thing ahead', () => {
		const { rows, due, next } = thisWeek([date('far', 30), todo('near', 9)], 5);
		expect(rows).toEqual([]);
		expect(due).toBe(0);
		expect(next?.key).toBe('near');
	});

	it('nothing at all: rows empty, due 0, next null', () => {
		expect(thisWeek([], 5)).toEqual({ rows: [], due: 0, next: null });
	});

	it('a birthday today without a ready gift is bad, in 5 days it warns, with a ready gift it is ok', () => {
		const { rows } = thisWeek(
			[date('today', 0, 'ideas'), date('soon', 5, 'none'), date('ready', 0, 'ready')],
			5
		);
		const tones = Object.fromEntries(rows.map((row) => [row.key, row.tone]));
		expect(tones).toEqual({ today: 'bad', soon: 'warn', ready: 'ok' });
	});

	it('an occasion with three people without a gift is bad, with one it warns, with only gifts to buy it warns, with everything ready it is ok', () => {
		const { rows } = thisWeek(
			[
				occasion('three', 1, { ready: 0, toBuy: 0, nothing: 3 }),
				occasion('one', 1, { ready: 2, toBuy: 0, nothing: 1 }),
				occasion('toBuy', 1, { ready: 1, toBuy: 2, nothing: 0 }),
				occasion('ready', 1, { ready: 3, toBuy: 0, nothing: 0 })
			],
			5
		);
		const tones = Object.fromEntries(rows.map((row) => [row.key, row.tone]));
		expect(tones).toEqual({ three: 'bad', one: 'warn', toBuy: 'warn', ready: 'ok' });
	});

	it('a cap of 0 throws RangeError: cap must be at least 1', () => {
		let caught: unknown;
		try {
			thisWeek([], 0);
		} catch (error) {
			caught = error;
		}
		expect(caught).toBeInstanceOf(RangeError);
		expect(caught instanceof Error && caught.message).toBe('cap must be at least 1');
	});

	it('a to-do due in 7 days is due', () => {
		const { rows, due } = thisWeek([todo('seven', 7)], 5);
		expect(keys(rows)).toEqual(['seven']);
		expect(due).toBe(1);
	});

	it('an outing 7 days away is due, one 8 days away is not', () => {
		const { rows, due, next } = thisWeek([outing('seven', 7), outing('eight', 8)], 5);
		expect(keys(rows)).toEqual(['seven']);
		expect(due).toBe(1);
		expect(next?.key).toBe('eight');
	});

	it('a date or occasion already passed is not due', () => {
		const { rows, due, next } = thisWeek(
			[date('past', -1, 'ready'), occasion('past', -1, { ready: 1, toBuy: 0, nothing: 0 })],
			5
		);
		expect(rows).toEqual([]);
		expect(due).toBe(0);
		expect(next).toBeNull();
	});

	it('an overdue to-do is bad, one due today has no tone', () => {
		const { rows } = thisWeek([todo('late', -2), todo('today', 0)], 5);
		const tones = Object.fromEntries(rows.map((row) => [row.key, row.tone]));
		expect(tones).toEqual({ late: 'bad', today: null });
	});

	it('a birthday 1 and 7 days away warns, 8 days away has no tone', () => {
		const { rows } = thisWeek(
			[date('one', 1, 'none'), date('seven', 7, 'none'), date('eight', 8, 'none')],
			5
		);
		const tones = Object.fromEntries(rows.map((row) => [row.key, row.tone]));
		expect(tones).toEqual({ one: 'warn', seven: 'warn', eight: null });
	});

	it('a birthday with no gift value counts as not ready', () => {
		const { rows } = thisWeek([date('unknown', 0)], 5);
		expect(rows[0]?.tone).toBe('bad');
	});

	it('a ready gift is ok on any day', () => {
		const { rows } = thisWeek([date('far', 12, 'ready')], 5);
		expect(rows[0]?.tone).toBe('ok');
	});

	it('an occasion with two people without a gift warns, one with nothing left has no tone', () => {
		const { rows } = thisWeek(
			[
				occasion('two', 1, { ready: 1, toBuy: 0, nothing: 2 }),
				occasion('done', 1, { ready: 0, toBuy: 0, nothing: 0 })
			],
			5
		);
		const tones = Object.fromEntries(rows.map((row) => [row.key, row.tone]));
		expect(tones).toEqual({ two: 'warn', done: null });
	});

	it('a day-less outing that asks is due and sorts after the dated items', () => {
		const { rows, due } = thisWeek([outing('asks', null, true), todo('dated', 3)], 5);
		expect(keys(rows)).toEqual(['dated', 'asks']);
		expect(due).toBe(2);
	});

	it('a cap that is not a number throws RangeError: cap must be at least 1', () => {
		let caught: unknown;
		try {
			thisWeek([], Number.NaN);
		} catch (error) {
			caught = error;
		}
		expect(caught).toBeInstanceOf(RangeError);
		expect(caught instanceof Error && caught.message).toBe('cap must be at least 1');
	});
});

describe('occasionTone', () => {
	it('is the tone the card gives the same counts, and none with nobody', () => {
		expect([
			occasionTone({ ready: 1, toBuy: 1, nothing: 0 }),
			occasionTone({ ready: 2, toBuy: 0, nothing: 0 }),
			occasionTone({ ready: 0, toBuy: 0, nothing: 0 })
		]).toEqual(['warn', 'ok', null]);
	});
});
