import { describe, expect, test } from 'bun:test';
import { anyAhead, homeAheadItems } from './this-week-items';

const TODAY = '2050-06-15';

const todo = (id: string, dueOn: string | null, done = false) => ({
	todo: { id, dueOn },
	done
});

const date = (contactId: string, fields: { giftIdeas?: number; readyGifts?: string[] } = {}) => ({
	contactId,
	dateId: null,
	kind: 'birthday',
	date: '2050-06-20',
	daysUntil: 5,
	giftIdeas: fields.giftIdeas ?? 0,
	readyGifts: fields.readyGifts ?? []
});

const plan = (id: string, on: string) => ({ plan: { id }, on });

const christmas = (daysUntil: number) => ({
	date: '2050-12-24',
	daysUntil,
	people: 4,
	ready: 1,
	toBuy: 2,
	nothing: 1,
	firstWithNothing: 'Cleo'
});

const items = (input: {
	todos?: ReturnType<typeof todo>[];
	dates?: ReturnType<typeof date>[];
	asking?: ReturnType<typeof plan>[];
	coming?: ReturnType<typeof plan>[];
	christmas?: ReturnType<typeof christmas> | null;
}) =>
	homeAheadItems(
		input.todos ?? [],
		input.dates ?? [],
		input.asking ?? [],
		input.coming ?? [],
		input.christmas ?? null,
		TODAY
	);

describe('homeAheadItems', () => {
	test('a to-do due tomorrow has days 1', () => {
		expect(items({ todos: [todo('a', '2050-06-16')] })).toMatchObject([
			{ kind: 'todo', key: 'todo:a', days: 1 }
		]);
	});

	test('an overdue to-do counts back over a month end', () => {
		expect(items({ todos: [todo('a', '2050-05-31')] })[0]?.days).toBe(-15);
	});

	test('a to-do without a day has days null', () => {
		expect(items({ todos: [todo('a', null)] })[0]?.days).toBeNull();
	});

	test('a ticked to-do is left out', () => {
		const found = items({ todos: [todo('a', TODAY, true), todo('b', TODAY)] });
		expect(found.map((item) => item.key)).toEqual(['todo:b']);
	});

	test('a date with a bought gift is ready, with ideas only is ideas, without is none', () => {
		const found = items({
			dates: [
				date('a', { readyGifts: ['Scarf'], giftIdeas: 2 }),
				date('b', { giftIdeas: 2 }),
				date('c')
			]
		});
		expect(found.map((item) => [item.kind, item.days, item.gift])).toEqual([
			['date', 5, 'ready'],
			['date', 5, 'ideas'],
			['date', 5, 'none']
		]);
	});

	test('a passed outing that asks carries asks', () => {
		const found = items({
			asking: [plan('old', '2050-06-12')],
			coming: [plan('new', '2050-06-22')]
		});
		expect(found).toMatchObject([
			{ kind: 'outing', key: 'plan:old', days: -3, asks: true },
			{ kind: 'outing', key: 'plan:new', days: 7 }
		]);
		expect(found[1]?.asks).toBeUndefined();
	});

	test('Christmas in 14 days is an occasion item', () => {
		const found = items({ christmas: christmas(14) });
		expect(found).toEqual([
			{
				kind: 'occasion',
				key: 'christmas',
				days: 14,
				occasion: { ready: 1, toBuy: 2, nothing: 1 },
				item: { kind: 'occasion', christmas: christmas(14) }
			}
		]);
	});

	test('no Christmas data adds no item', () => {
		expect(items({ todos: [todo('a', TODAY)] }).map((item) => item.kind)).toEqual(['todo']);
	});

	test('no data gives no items', () => {
		expect(items({})).toEqual([]);
	});
});

describe('anyAhead', () => {
	const week = { dates: [], outings: [], christmas: null };

	test('nothing dated is nothing ahead', () => {
		expect(anyAhead(week, [], [todo('a', null)])).toBe(false);
	});

	test('Christmas alone is something ahead', () => {
		expect(anyAhead({ ...week, christmas: christmas(3) }, [], [])).toBe(true);
	});

	test('a date, an outing, an asking outing or a to-do with a day each count', () => {
		expect([
			anyAhead({ ...week, dates: [date('a')] }, [], []),
			anyAhead({ ...week, outings: [plan('o', TODAY)] }, [], []),
			anyAhead(week, [plan('old', TODAY)], []),
			anyAhead(week, [], [todo('a', TODAY)])
		]).toEqual([true, true, true, true]);
	});
});
