import { describe, expect, it } from 'bun:test';
import {
	christmasCounts,
	christmasGiven,
	christmasPeople,
	entryBeforePutOn,
	entryBeforeTakeOff,
	sortChristmasRows,
	undoListAction
} from './christmas-list';

const EVE = '2050-12-24';
const base = { eve: EVE, entries: [], planned: [], lastGiven: [] };
const people = (input: Partial<Parameters<typeof christmasPeople>[0]>) =>
	christmasPeople({ ...base, ...input });

describe('christmasPeople', () => {
	it('a person with an idea is to buy', () => {
		expect(people({ planned: [{ contactId: 'a', state: 'idea' }] })).toEqual([
			{ contactId: 'a', state: 'toBuy', ideas: 1, bought: 0 }
		]);
	});

	it('a person with a bought gift is ready even with further ideas', () => {
		expect(
			people({
				planned: [
					{ contactId: 'a', state: 'idea' },
					{ contactId: 'a', state: 'bought' }
				]
			})
		).toEqual([{ contactId: 'a', state: 'ready', ideas: 1, bought: 1 }]);
	});

	it('a person given a Christmas gift last year and nothing now has nothing', () => {
		expect(people({ lastGiven: [{ contactId: 'a', givenOn: '2049-12-24' }] })).toEqual([
			{ contactId: 'a', state: 'nothing', ideas: 0, bought: 0 }
		]);
	});

	it('a gift given 401 days before Christmas Eve does not put a person on the list', () => {
		expect(people({ lastGiven: [{ contactId: 'a', givenOn: '2049-11-18' }] })).toEqual([]);
		expect(people({ lastGiven: [{ contactId: 'a', givenOn: '2049-11-19' }] })).toHaveLength(1);
	});

	it('a person put on the list by hand has nothing', () => {
		expect(people({ entries: [{ contactId: 'a', onList: true }] })).toEqual([
			{ contactId: 'a', state: 'nothing', ideas: 0, bought: 0 }
		]);
	});

	it('a person taken off is not listed although given to last year', () => {
		expect(
			people({
				entries: [{ contactId: 'a', onList: false }],
				lastGiven: [{ contactId: 'a', givenOn: '2049-12-24' }]
			})
		).toEqual([]);
	});

	it('a person taken off but with a new idea is listed', () => {
		expect(
			people({
				entries: [{ contactId: 'a', onList: false }],
				planned: [{ contactId: 'a', state: 'idea' }]
			})
		).toEqual([{ contactId: 'a', state: 'toBuy', ideas: 1, bought: 0 }]);
	});

	it('nobody gives an empty list and zero counts', () => {
		expect(people({})).toEqual([]);
		expect(christmasCounts([])).toEqual({ ready: 0, toBuy: 0, nothing: 0 });
	});

	it('eleven people count with two digits', () => {
		const planned = Array.from({ length: 11 }, (_, i) => ({
			contactId: `p${i}`,
			state: 'bought' as const
		}));
		expect(christmasCounts(people({ planned }))).toEqual({ ready: 11, toBuy: 0, nothing: 0 });
	});
});

describe('a gift given for this Christmas', () => {
	it('makes the person ready from 1 October of the Eve year', () => {
		expect(people({ lastGiven: [{ contactId: 'a', givenOn: '2050-10-01' }] })).toEqual([
			{ contactId: 'a', state: 'ready', ideas: 0, bought: 1 }
		]);
		expect(people({ lastGiven: [{ contactId: 'a', givenOn: '2050-09-30' }] })).toEqual([
			{ contactId: 'a', state: 'nothing', ideas: 0, bought: 0 }
		]);
	});

	it('lists a person taken off, as a planned gift does', () => {
		expect(
			people({
				entries: [{ contactId: 'a', onList: false }],
				lastGiven: [{ contactId: 'a', givenOn: '2050-12-20' }]
			})
		).toEqual([{ contactId: 'a', state: 'ready', ideas: 0, bought: 1 }]);
	});
});

describe('christmasGiven', () => {
	const gift = (givenOn: string, title: string) => ({ givenOn, title });

	it('splits this Christmas from the last one at 1 October', () => {
		expect(
			christmasGiven(EVE, [
				gift('2050-12-20', 'Scarf'),
				gift('2050-10-01', 'Book'),
				gift('2050-09-30', 'Old'),
				gift('2049-12-24', 'Older')
			])
		).toEqual({ thisYear: ['Scarf', 'Book'], lastYear: 'Old' });
	});

	it('has nothing for no gift', () => {
		expect(christmasGiven(EVE, [])).toEqual({ thisYear: [], lastYear: null });
	});
});

describe('sortChristmasRows', () => {
	const row = (firstName: string, state: 'nothing' | 'toBuy' | 'ready') => ({ firstName, state });

	it('puts nothing before to buy before ready, whatever the names', () => {
		const sorted = sortChristmasRows(
			[row('Anna', 'ready'), row('Ida', 'toBuy'), row('Zoe', 'nothing')],
			'de'
		);
		expect(sorted.map((r) => r.firstName)).toEqual(['Zoe', 'Ida', 'Anna']);
	});

	it('sorts one state by first name in the language, not by code point', () => {
		const names = (locale: string) =>
			sortChristmasRows([row('Zoe', 'nothing'), row('Örs', 'nothing')], locale).map(
				(r) => r.firstName
			);
		expect(names('de')).toEqual(['Örs', 'Zoe']);
		// Swedish puts Ö after Z, so the order comes from the locale handed in.
		expect(names('sv')).toEqual(['Zoe', 'Örs']);
	});
});

describe('undoListAction', () => {
	it('restores an on entry by putting on, an off entry by taking off, no entry by clearing', () => {
		expect(undoListAction('on')).toBe('putOnList');
		expect(undoListAction('off')).toBe('takeOffList');
		expect(undoListAction('none')).toBe('clearListEntry');
	});

	it('names the entry a person had before a put-on or a take-off', () => {
		expect(entryBeforePutOn(['a'], 'a')).toBe('off');
		expect(entryBeforePutOn(['a'], 'b')).toBe('none');
		expect(entryBeforeTakeOff({ byHand: true })).toBe('on');
		expect(entryBeforeTakeOff({ byHand: false })).toBe('none');
	});
});
