import { describe, expect, it } from 'bun:test';
import * as v from 'valibot';
import {
	StockAddSchema,
	StockAssignSchema,
	StockEditSchema,
	StockRemoveSchema
} from './stock-payloads';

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
			ean: null,
			description: null,
			visibility: 'shared'
		});
	});

	it('empties blank texts', () => {
		const parsed = v.parse(StockAddSchema, { ...added, storedAt: '  ', boughtAt: '' });
		expect([parsed.storedAt, parsed.boughtAt]).toEqual([null, null]);
	});

	it('takes a code and a description, their bounds left to the use-case', () => {
		const parsed = v.parse(StockEditSchema, {
			...added,
			stockItemId: 'st-1',
			ean: 'no code',
			description: 'a'.repeat(601)
		});
		expect([parsed.ean, parsed.description?.length]).toEqual(['no code', 601]);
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
	it('leaves out a code and a description that were not sent, and empties blank ones', () => {
		const edited = { ...added, stockItemId: 'st-1' };
		const old = v.parse(StockEditSchema, edited);
		expect(['ean' in old, 'description' in old]).toEqual([false, false]);
		const emptied = v.parse(StockEditSchema, { ...edited, ean: ' ', description: null });
		expect([emptied.ean, emptied.description]).toEqual([null, null]);
	});

	it('name the item', () => {
		expect(v.parse(StockEditSchema, { ...added, stockItemId: 'st-1' }).stockItemId).toBe('st-1');
		expect(v.safeParse(StockEditSchema, added).success).toBe(false);
		expect(v.parse(StockRemoveSchema, { stockItemId: 'st-1' })).toEqual({ stockItemId: 'st-1' });
		expect(v.safeParse(StockRemoveSchema, { stockItemId: '' }).success).toBe(false);
	});
});

describe('stock.assign', () => {
	const assigned = {
		stockItemId: 'st-1',
		contactIds: ['mia', 'ben'],
		occasion: 'birthday' as const
	};

	it('takes the item, the people and the occasion; the giver is us unless named', () => {
		expect(v.parse(StockAssignSchema, assigned)).toEqual({ ...assigned, giver: null });
		const named = {
			...assigned,
			giver: { contactId: 'oma' },
			coGivers: [{ household: true as const }]
		};
		expect(v.parse(StockAssignSchema, named)).toEqual(named);
	});

	it('leaves nobody at all to the use-case, which says why', () => {
		expect(v.parse(StockAssignSchema, { ...assigned, contactIds: [] }).contactIds).toEqual([]);
	});

	it('refuses an unknown occasion, an empty person id, a missing item and more people than a box holds', () => {
		for (const bad of [
			{ ...assigned, occasion: 'easter' },
			{ ...assigned, contactIds: [''] },
			{ ...assigned, stockItemId: '' },
			{ ...assigned, contactIds: Array.from({ length: 100 }, (_, i) => `p${i}`) },
			{ ...assigned, giver: { contactId: '' } }
		])
			expect(v.safeParse(StockAssignSchema, bad).success).toBe(false);
	});
});
