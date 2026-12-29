import { describe, expect, it } from 'bun:test';
import {
	cardDay,
	placeFilter,
	shelves,
	stockPlaces,
	wholeFromForm,
	withoutName,
	withSomethingFree
} from './stock';

const item = (storedAt: string | null, free: number, usedUp = false, id = storedAt ?? 'none') => ({
	id,
	storedAt,
	free,
	usedUp
});

describe('wholeFromForm', () => {
	it('reads a whole number, blank as none and anything else as invalid', () => {
		expect(wholeFromForm(' 12 ')).toBe(12);
		expect(wholeFromForm('0')).toBe(0);
		expect(wholeFromForm('')).toBeNull();
		expect(wholeFromForm(null)).toBeNull();
		expect(wholeFromForm('2.5')).toBe('invalid');
		expect(wholeFromForm('-1')).toBe('invalid');
		expect(wholeFromForm('two')).toBe('invalid');
		expect(wholeFromForm('1000')).toBe('invalid');
	});
});

describe('stockPlaces', () => {
	it('offers where stock waits first, then where bought gifts wait, each once', () => {
		expect(
			stockPlaces([item('Attic', 1), item(null, 1), item('Office', 0, true)], ['Office', 'Garage'])
		).toEqual(['Attic', 'Office', 'Garage']);
	});

	it('offers nothing when nothing was ever kept anywhere', () => {
		expect(stockPlaces([item(null, 1)], [])).toEqual([]);
	});
});

describe('placeFilter', () => {
	it('names each place of a box in use once, in the order of the list', () => {
		expect(
			placeFilter([item('Attic', 1), item('Office', 0), item('Attic', 2), item(null, 1)])
		).toEqual(['Attic', 'Office']);
	});

	it('offers no filter with a single place, or when only a used-up box is elsewhere', () => {
		expect(placeFilter([item('Attic', 1), item('Attic', 2)])).toEqual([]);
		expect(placeFilter([item('Attic', 1), item('Office', 0, true)])).toEqual([]);
		expect(placeFilter([])).toEqual([]);
	});
});

describe('shelves', () => {
	const list = [
		item('Attic', 1, false, 'a'),
		item('Office', 0, true, 'b'),
		item('Attic', 0, true, 'c'),
		item('Office', 0, false, 'd')
	];

	it('folds the used-up boxes away and keeps the order', () => {
		const { open, givenAway } = shelves(list, null);
		expect(open.map((i) => i.id)).toEqual(['a', 'd']);
		expect(givenAway.map((i) => i.id)).toEqual(['b', 'c']);
	});

	it('keeps only the boxes at the chosen place, folded ones too', () => {
		const { open, givenAway } = shelves(list, 'Attic');
		expect(open.map((i) => i.id)).toEqual(['a']);
		expect(givenAway.map((i) => i.id)).toEqual(['c']);
	});

	it('is empty for an empty stock', () => {
		expect(shelves([], null)).toEqual({ open: [], givenAway: [] });
	});
});

describe('withSomethingFree', () => {
	it('counts the items with at least one free piece', () => {
		expect(withSomethingFree([item('A', 2), item('B', 0), item('C', 1)])).toBe(2);
		expect(withSomethingFree([])).toBe(0);
	});
});

describe('cardDay', () => {
	it('is the purchase day when the item has one', () => {
		expect(cardDay({ boughtOn: '2026-12-12', addedOn: '2026-12-28' })).toEqual({
			kind: 'bought',
			day: '2026-12-12'
		});
	});

	it('is the capture day otherwise', () => {
		expect(cardDay({ boughtOn: null, addedOn: '2026-12-28' })).toEqual({
			kind: 'added',
			day: '2026-12-28'
		});
	});
});

describe('withoutName', () => {
	it('is an item whose title is its code', () => {
		expect(withoutName({ title: '4002051741938', ean: '4002051741938' })).toBe(true);
	});

	it('is not a number typed as a name without a code, nor a named item with one', () => {
		expect(withoutName({ title: '4002051741938', ean: null })).toBe(false);
		expect(withoutName({ title: 'Abgestaubt!', ean: '4002051741938' })).toBe(false);
	});
});
