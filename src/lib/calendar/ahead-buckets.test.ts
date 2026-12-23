import { describe, expect, it } from 'bun:test';
import { aheadBuckets } from './ahead-buckets';
import type { AheadItem, AheadKind } from './this-week';

const item = (key: string, days: number | null, kind: AheadKind = 'todo'): AheadItem<null> => ({
	kind,
	key,
	days,
	item: null
});

const shown = (items: AheadItem<null>[], daysLeft = 15) =>
	aheadBuckets(items, daysLeft).map((b) => [b.bucket, b.items.map((i) => i.key)]);

describe('aheadBuckets', () => {
	it('an overdue to-do is in Overdue', () => {
		expect(shown([item('a', -1)])).toEqual([['overdue', ['a']]]);
	});

	it('an item of today is in Today', () => {
		expect(shown([item('a', 0)])).toEqual([['today', ['a']]]);
	});

	it('days 7 is This week and days 8 is Later this month', () => {
		expect(shown([item('a', 1), item('b', 7), item('c', 8)])).toEqual([
			['week', ['a', 'b']],
			['month', ['c']]
		]);
	});

	it('the last day of the month is Later this month and the day after is Later', () => {
		expect(shown([item('a', 15), item('b', 16)])).toEqual([
			['month', ['a']],
			['later', ['b']]
		]);
	});

	it('with three days left in the month nothing is Later this month', () => {
		expect(shown([item('a', 3), item('b', 8)], 3)).toEqual([
			['week', ['a']],
			['later', ['b']]
		]);
	});

	it('an item without a day is in No day, last', () => {
		expect(shown([item('b', null), item('c', 40), item('a', null, 'outing')])).toEqual([
			['later', ['c']],
			['noDay', ['b', 'a']]
		]);
	});

	it('empty buckets are left out', () => {
		expect(shown([item('a', -3), item('b', 40)])).toEqual([
			['overdue', ['a']],
			['later', ['b']]
		]);
	});

	it('nothing gives no bucket', () => {
		expect(aheadBuckets([], 15)).toEqual([]);
	});

	it('days 10 sorts after days 9 (numbers, not text)', () => {
		expect(shown([item('ten', 10), item('nine', 9)])).toEqual([['month', ['nine', 'ten']]]);
	});

	it('on one day the kinds are to-do, date, occasion, outing, then the input order', () => {
		const same = [
			item('outing', 2, 'outing'),
			item('occasion', 2, 'occasion'),
			item('date', 2, 'date'),
			item('todo1', 2),
			item('todo2', 2)
		];
		expect(shown(same)).toEqual([['week', ['todo1', 'todo2', 'date', 'occasion', 'outing']]]);
	});
});
