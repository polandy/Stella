import { describe, expect, test } from 'bun:test';
import { personAhead, personAheadItems } from './person-ahead';
import type { AheadItem } from './this-week';

const item = (
	key: string,
	kind: AheadItem<string>['kind'],
	days: number | null,
	more: Partial<AheadItem<string>> = {}
): AheadItem<string> => ({ kind, key, days, item: key, ...more });

const keys = (items: AheadItem<string>[], cap = 4) =>
	personAhead(items, cap).rows.map((row) => row.key);

describe('personAhead', () => {
	test('an overdue to-do is first', () => {
		expect(keys([item('birthday', 'date', 0), item('late', 'todo', -2)])).toEqual([
			'late',
			'birthday'
		]);
	});

	test('a to-do without a day is left out', () => {
		expect(keys([item('someday', 'todo', null), item('soon', 'todo', 1)])).toEqual(['soon']);
	});

	test('a birthday in 60 days is in, in 61 days is out', () => {
		expect(
			keys([item('in', 'date', 60), item('out', 'date', 61), item('gone', 'date', -1)])
		).toEqual(['in']);
	});

	test('a passed outing that asks is in, one that does not ask is out', () => {
		expect(
			keys([item('asking', 'outing', -3, { asks: true }), item('silent', 'outing', -3)])
		).toEqual(['asking']);
	});

	test('an outing far ahead is in', () => {
		expect(keys([item('far', 'outing', 400)])).toEqual(['far']);
	});

	test('an occasion is no row of a person', () => {
		expect(keys([item('christmas', 'occasion', 3)])).toEqual([]);
	});

	test('five items with cap 4 give four rows and one more', () => {
		const found = personAhead(
			[1, 2, 3, 4, 5].map((day) => item(`t${day}`, 'todo', day)),
			4
		);
		expect(found.rows.map((row) => row.key)).toEqual(['t1', 't2', 't3', 't4']);
		expect(found.more).toBe(1);
	});

	test('nothing gives no rows and zero more', () => {
		expect(personAhead([], 4)).toEqual({ rows: [], more: 0 });
	});

	test('days 12 sorts after days 3', () => {
		expect(keys([item('twelve', 'todo', 12), item('three', 'todo', 3)])).toEqual([
			'three',
			'twelve'
		]);
	});

	test('one day orders to-do, date, outing, then input order', () => {
		expect(
			keys([
				item('outing', 'outing', 2),
				item('date', 'date', 2),
				item('first', 'todo', 2),
				item('second', 'todo', 2)
			])
		).toEqual(['first', 'second', 'date', 'outing']);
	});
});

const TODAY = '2050-06-15';

const plan = (id: string, over: object = {}) => ({
	id,
	when: { kind: 'on_date' as const, on: '2050-06-20' },
	bookedAt: null,
	createdAt: Date.parse('2050-01-01T12:00:00Z'),
	doneOn: null,
	visibility: 'shared' as const,
	hiddenFromPerson: false,
	...over
});

const map = (input: Partial<Parameters<typeof personAheadItems>[0]>) =>
	personAheadItems({
		todos: [],
		dates: [],
		plans: [],
		contactId: 'c1',
		birth: null,
		today: TODAY,
		...input
	}).map(({ kind, key, days, asks, gift }) => ({ kind, key, days, asks, gift }));

describe('personAheadItems', () => {
	test('a to-do counts its days from today, none without a day, a just ticked one stays', () => {
		expect(
			map({
				todos: [
					{ todo: { id: 'a', dueOn: '2050-06-13' }, done: false },
					{ todo: { id: 'b', dueOn: null }, done: false },
					{ todo: { id: 'c', dueOn: TODAY }, done: true }
				]
			}).map(({ key, days }) => [key, days])
		).toEqual([
			['todo:a', -2],
			['todo:b', null],
			['todo:c', 0]
		]);
	});

	test('a date keeps its days and says where its gift stands', () => {
		const date = {
			dateId: null,
			kind: 'birthday',
			date: '2050-06-25',
			daysUntil: 10,
			giftIdeas: 0,
			readyGifts: [] as string[]
		};
		expect(
			map({
				dates: [
					date,
					{ ...date, dateId: 'd2', giftIdeas: 2 },
					{ ...date, dateId: 'd3', readyGifts: ['Kite'] }
				]
			}).map(({ kind, days, gift }) => [kind, days, gift])
		).toEqual([
			['date', 10, 'none'],
			['date', 10, 'ideas'],
			['date', 10, 'ready']
		]);
	});

	test('a dated outing is ahead, booked or not; a done or undated one is not there', () => {
		expect(
			map({
				plans: [
					plan('open'),
					plan('booked', { bookedAt: 1 }),
					plan('done', { doneOn: '2050-06-01' }),
					plan('undated', { when: null })
				]
			}).map(({ key, days }) => [key, days])
		).toEqual([
			['plan:open', 5],
			['plan:booked', 5]
		]);
	});

	test('a running month counts to its last day', () => {
		expect(map({ plans: [plan('june', { when: { kind: 'in_month', on: '2050-06' } })] })).toEqual([
			expect.objectContaining({ key: 'plan:june', days: 15 })
		]);
	});

	test('a passed outing asks for a week, then no longer', () => {
		const passed = (id: string, on: string) => plan(id, { when: { kind: 'on_date', on } });
		expect(map({ plans: [passed('week', '2050-06-08'), passed('older', '2050-06-07')] })).toEqual([
			{ kind: 'outing', key: 'plan:week', days: -7, asks: true, gift: undefined }
		]);
	});
});
