import { describe, expect, it } from 'bun:test';
import * as v from 'valibot';
import { StockAddSchema, StockEditSchema, StockRemoveSchema } from './stock-payloads';

// What a stock command may carry (docs/dev/02 §2.25.17).

const added = { title: '  Lego fire station ', count: 2 };

describe('stock.add', () => {
	it('takes a title and a count, the rest empty and shared', () => {
		expect(v.parse(StockAddSchema, added)).toEqual({
			title: 'Lego fire station',
			note: null,
			url: null,
			value: null,
			count: 2,
			ageFrom: null,
			ageTo: null,
			boughtOn: null,
			boughtAt: null,
			storedAt: null,
			visibility: 'shared'
		});
	});

	it('empties blank texts', () => {
		const parsed = v.parse(StockAddSchema, { ...added, storedAt: '  ', boughtAt: '' });
		expect([parsed.storedAt, parsed.boughtAt]).toEqual([null, null]);
	});

	it('refuses a blank title, a missing or fractional count, a fractional age and a bad value', () => {
		for (const bad of [
			{ ...added, title: '  ' },
			{ title: 'Kite' },
			{ ...added, count: 1.5 },
			{ ...added, count: '2' },
			{ ...added, ageFrom: 6.5 },
			{ ...added, value: -1 },
			{ ...added, visibility: 'everyone' }
		])
			expect(v.safeParse(StockAddSchema, bad).success).toBe(false);
	});
});

describe('stock.edit and stock.remove', () => {
	it('name the item', () => {
		expect(v.parse(StockEditSchema, { ...added, stockItemId: 'st-1' }).stockItemId).toBe('st-1');
		expect(v.safeParse(StockEditSchema, added).success).toBe(false);
		expect(v.parse(StockRemoveSchema, { stockItemId: 'st-1' })).toEqual({ stockItemId: 'st-1' });
		expect(v.safeParse(StockRemoveSchema, { stockItemId: '' }).success).toBe(false);
	});
});
