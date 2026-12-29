import { describe, expect, it } from 'bun:test';
import { readStockForm, stockAddCommand } from './stock-command';

const formOf = (fields: Record<string, string>) => {
	const data = new FormData();
	for (const [key, value] of Object.entries(fields)) data.set(key, value);
	return data;
};

describe('readStockForm', () => {
	it('reads every field of the item, blanks as none', () => {
		const reading = readStockForm(
			formOf({
				title: ' Puzzle 500 ',
				note: 'Rainbow box',
				url: 'https://shop.example/puzzle',
				value: '25',
				count: '3',
				ageFrom: '6',
				ageTo: '',
				boughtOn: '2026-12-01',
				boughtAt: 'Toy Corner',
				storedAt: 'Attic',
				ean: ' 4002051741938 ',
				description: 'Ages 6+',
				visibility: 'private'
			})
		);
		expect(reading).toEqual({
			ok: true,
			content: {
				title: 'Puzzle 500',
				note: 'Rainbow box',
				url: 'https://shop.example/puzzle',
				value: 25,
				count: 3,
				ageFrom: 6,
				ageTo: null,
				boughtOn: '2026-12-01',
				boughtAt: 'Toy Corner',
				storedAt: 'Attic',
				ean: '4002051741938',
				description: 'Ages 6+',
				visibility: 'private'
			}
		});
	});

	it('shares the item unless it is asked to be private', () => {
		const reading = readStockForm(formOf({ title: 'Kite', count: '1' }));
		expect(reading.ok && reading.content.visibility).toBe('shared');
		expect(reading.ok && reading.content.note).toBeNull();
	});

	it('names the count when it is blank, broken, none or past the most', () => {
		for (const count of ['', 'two', '1.5', '0', '100'])
			expect(readStockForm(formOf({ title: 'Kite', count }))).toEqual({
				ok: false,
				mistake: 'count'
			});
		expect(readStockForm(formOf({ title: 'Kite', count: '99' })).ok).toBe(true);
	});

	it('names a value that is no whole amount', () => {
		expect(readStockForm(formOf({ title: 'Kite', count: '1', value: '12.50' }))).toEqual({
			ok: false,
			mistake: 'value'
		});
	});

	it('names an age out of range, and ages the wrong way round', () => {
		expect(readStockForm(formOf({ title: 'Kite', count: '1', ageFrom: '0' }))).toEqual({
			ok: false,
			mistake: 'age'
		});
		expect(readStockForm(formOf({ title: 'Kite', count: '1', ageTo: '151' }))).toEqual({
			ok: false,
			mistake: 'age'
		});
		expect(readStockForm(formOf({ title: 'Kite', count: '1', ageFrom: 'six' }))).toEqual({
			ok: false,
			mistake: 'age'
		});
		expect(readStockForm(formOf({ title: 'Kite', count: '1', ageFrom: '8', ageTo: '6' }))).toEqual({
			ok: false,
			mistake: 'ages'
		});
		expect(readStockForm(formOf({ title: 'Kite', count: '1', ageFrom: '6', ageTo: '6' })).ok).toBe(
			true
		);
	});
});

describe('stockAddCommand', () => {
	it('wraps the item as the command the outbox keeps', () => {
		expect(stockAddCommand(formOf({ title: 'Kite', count: '2', storedAt: 'Attic' }), 'c1')).toEqual(
			{
				id: 'c1',
				type: 'stock.add',
				payload: {
					title: 'Kite',
					note: null,
					url: null,
					value: null,
					count: 2,
					ageFrom: null,
					ageTo: null,
					boughtOn: null,
					boughtAt: null,
					storedAt: 'Attic',
					ean: null,
					description: null,
					visibility: 'shared'
				}
			}
		);
	});

	it('is none without a title or with a wrong number, so the action says why', () => {
		expect(stockAddCommand(formOf({ count: '2' }), 'c1')).toBeNull();
		expect(stockAddCommand(formOf({ title: 'Kite', count: '0' }), 'c1')).toBeNull();
		expect(stockAddCommand(formOf({ title: 'Kite', count: '1', value: 'a lot' }), 'c1')).toBeNull();
	});
});
