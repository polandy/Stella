import { describe, expect, it } from 'bun:test';
import { countIn, itemsFor, peopleFor, type FitItem, type FitPerson } from './stock-fit';

const TODAY = '2026-12-21';

describe('countIn', () => {
	it.each([
		['3 Lego-Sets', 3, 'Lego-Sets'],
		['3× Lego-Sets', 3, 'Lego-Sets'],
		['3 x Lego-Sets', 3, 'Lego-Sets'],
		['zwei Puzzles', 2, 'Puzzles'],
		['eine Duftkerze', 1, 'Duftkerze'],
		['ein Buch', 1, 'Buch'],
		['zwölf Kerzen', 12, 'Kerzen'],
		['two candles', 2, 'candles'],
		['a yo-yo', 1, 'yo-yo'],
		['twelve books', 12, 'books'],
		['12 books', 12, 'books'],
		['Lego-Sets', 1, 'Lego-Sets'],
		['13 Dinge', 13, 'Dinge'],
		['7 Zwerge und 3 Schweine', 7, 'Zwerge und 3 Schweine'],
		['3D puzzle', 1, '3D puzzle'],
		['100 Dinge', 1, '100 Dinge'],
		['3', 1, '3'],
		['', 1, '']
	] as const)('%s is %i × %s', (text, count, title) => {
		expect(countIn(text)).toEqual({ count, title });
	});
});

const person = (id: string, more: Partial<FitPerson> = {}): FitPerson => ({
	id,
	recordedBirth: null,
	own: false,
	gone: false,
	holds: false,
	...more
});

describe('peopleFor an item', () => {
	const item = { ageFrom: null, ageTo: null };

	it('lists those with a birthday or Christmas Eve within 90 days, soonest first', () => {
		const found = peopleFor(
			item,
			[
				person('far', { recordedBirth: '1990-06-01' }),
				person('near', { recordedBirth: '1990-12-23' })
			],
			TODAY
		);
		expect(found.map((one) => [one.person.id, one.on, one.occasion])).toEqual([
			['near', '2026-12-23', 'birthday'],
			['far', '2026-12-24', 'christmas']
		]);
	});

	it('drops the reader, the departed, a holder and an age outside the item', () => {
		const found = peopleFor(
			{ ageFrom: 6, ageTo: 8 },
			[
				person('me', { own: true, recordedBirth: '2019-12-22' }),
				person('gone', { gone: true, recordedBirth: '2019-12-22' }),
				person('holds', { holds: true, recordedBirth: '2019-12-22' }),
				person('young', { recordedBirth: '2023-01-05' }),
				person('old', { recordedBirth: '2000-01-05' }),
				person('unknown'),
				person('fits', { recordedBirth: '2019-12-22' })
			],
			TODAY
		);
		expect(found.map((one) => one.person.id)).toEqual(['fits', 'unknown']);
	});

	it('weighs the age of a day without a year by the estimate beside it', () => {
		const found = peopleFor(
			{ ageFrom: 6, ageTo: 8 },
			[
				person('young', { recordedBirth: '--12-22', birthYearEstimate: '2023' }),
				person('fits', { recordedBirth: '--12-22', birthYearEstimate: '2019' })
			],
			TODAY
		);
		expect(found.map((one) => one.person.id)).toEqual(['fits']);
	});

	it('lists at most eight', () => {
		const many = Array.from({ length: 11 }, (_, i) => person(`p${i}`));
		expect(peopleFor(item, many, TODAY)).toHaveLength(8);
	});
});

const item = (id: string, more: Partial<FitItem> = {}): FitItem => ({
	id,
	title: id,
	ageFrom: null,
	ageTo: null,
	boughtOn: null,
	createdAt: 0,
	free: 1,
	...more
});

describe('itemsFor a person', () => {
	it('takes the free ones whose ages fit, earliest bought first, the given ones last', () => {
		const found = itemsFor(
			{ recordedBirth: '2019-03-01' },
			[
				item('new', { boughtOn: '2026-11-01' }),
				item('old', { boughtOn: '2026-01-01' }),
				item('none', { free: 0 }),
				item('toddler', { ageTo: 3 }),
				item('tractor', { boughtOn: '2025-01-01' })
			],
			[{ title: 'Tractor', givenOn: '2025-12-24' }],
			TODAY
		);
		expect(found.map((one) => [one.item.id, one.givenOn])).toEqual([
			['old', null],
			['new', null],
			['tractor', '2025-12-24']
		]);
	});

	it('rules an item out by the estimate beside a day without a year', () => {
		const found = itemsFor(
			{ recordedBirth: '--03-01', birthYearEstimate: '2019' },
			[item('toddler', { ageTo: 3 }), item('kite')],
			[],
			TODAY
		);
		expect(found.map((one) => one.item.id)).toEqual(['kite']);
	});

	it('lists at most eight', () => {
		const many = Array.from({ length: 10 }, (_, i) => item(`i${i}`));
		expect(itemsFor({ recordedBirth: null }, many, [], TODAY)).toHaveLength(8);
	});
});
