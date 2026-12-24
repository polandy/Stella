import { describe, expect, it } from 'bun:test';
import { christmasCounts, christmasPeople } from './christmas-list';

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

	it('nothing comes before to buy before ready', () => {
		const list = people({
			planned: [
				{ contactId: 'r', state: 'bought' },
				{ contactId: 'b', state: 'idea' },
				{ contactId: 'b2', state: 'idea' }
			],
			entries: [
				{ contactId: 'n', onList: true },
				{ contactId: 'n2', onList: true }
			]
		});
		expect(list.map((p) => p.contactId)).toEqual(['n', 'n2', 'b', 'b2', 'r']);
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
