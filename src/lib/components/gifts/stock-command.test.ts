import { describe, expect, it } from 'bun:test';
import { createTranslator, loadCatalog } from '#lib/i18n/translate.js';
import {
	fillFromCode,
	holdsMoreFields,
	parseStockAdded,
	readStockForm,
	stockAddCommand,
	stockAddedText,
	type StockFormItem
} from './stock-command';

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

	it('tells a code and a description that were not sent from empty ones', () => {
		const contentOf = (fields: Record<string, string>) => {
			const reading = readStockForm(formOf({ title: 'Kite', count: '1', ...fields }));
			if (!reading.ok) throw new Error(reading.mistake);
			return [reading.content.ean, reading.content.description];
		};
		expect(contentOf({})).toEqual([undefined, undefined]);
		expect(contentOf({ ean: '', description: ' ' })).toEqual([null, null]);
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

describe('a rewritten description', () => {
	it('reaches the payload as the description and brings nothing else along', () => {
		const typed = { title: 'Kite', count: '1', description: 'Old. Words.' };
		const before = stockAddCommand(formOf(typed), 'c1')!;
		const after = stockAddCommand(formOf({ ...typed, description: 'Kite · ages 6+.' }), 'c1')!;
		expect(after.payload).toEqual({ ...before.payload, description: 'Kite · ages 6+.' });
	});
});

describe('stockAddCommand', () => {
	const described = (description: string) =>
		stockAddCommand(formOf({ title: 'Kite', count: '1', description }), 'c1')?.payload.description;

	it('carries the typed description, its line breaks kept', () => {
		expect(described('For two.\nAges 6+')).toBe('For two.\nAges 6+');
	});

	it('sends a blank description, spaces or line breaks only, as none', () => {
		expect(described('  ')).toBeNull();
		expect(described('\n\r\n')).toBeNull();
	});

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

describe('holdsMoreFields', () => {
	const empty = { note: null, url: null, value: null, ageFrom: null, ageTo: null, boughtAt: null };
	const item = (over: object): StockFormItem => ({ ...plain, ...empty, ...over });

	it('is false for a new item and one with nothing folded away', () => {
		expect(holdsMoreFields(null)).toBe(false);
		expect(holdsMoreFields(item({}))).toBe(false);
	});

	it('is true for any one folded field, zero included', () => {
		for (const over of [
			{ note: 'n' },
			{ url: 'u' },
			{ value: 0 },
			{ ageFrom: 3 },
			{ ageTo: 6 },
			{ boughtAt: 's' }
		])
			expect(holdsMoreFields(item(over))).toBe(true);
	});
});

const plain: StockFormItem = {
	id: 's1',
	createdBy: 'u1',
	visibility: 'shared',
	title: 'Kite',
	note: null,
	url: null,
	value: null,
	count: 1,
	ageFrom: null,
	ageTo: null,
	boughtOn: '2026-12-01',
	boughtAt: null,
	storedAt: 'Attic',
	ean: null,
	description: null,
	photoId: null,
	addedOn: '2026-12-01'
};

describe('fillFromCode', () => {
	const sent = (fields: Record<string, string>, stored: string | null = null) => {
		const data = formOf({ count: '1', ...fields });
		fillFromCode(data, stored);
		return stockAddCommand(data, 'c1')?.payload;
	};

	it('sends the code normalised, a UPC-A as EAN-13', () => {
		expect(sent({ title: 'Kite', ean: '40020517 41938' })?.ean).toBe('4002051741938');
		expect(sent({ title: 'Kite', ean: '036000291452' })?.ean).toBe('0036000291452');
	});

	it('names an item after its code when no title is typed', () => {
		expect(sent({ title: '  ', ean: '4002051741938' })?.title).toBe('4002051741938');
		expect(sent({ title: 'Kite', ean: '4002051741938' })?.title).toBe('Kite');
	});

	it('leaves a bad code and a missing title for the refusal', () => {
		expect(sent({ title: '', ean: '' })).toBeUndefined();
		const data = formOf({ title: '', ean: '4002051741939' });
		fillFromCode(data, null);
		expect([data.get('title'), data.get('ean')]).toEqual(['', '4002051741939']);
	});

	it('counts one more under the stored title, with no description', () => {
		const payload = sent({ ean: '4002051741938', description: 'typed before' }, 'Abgestaubt!');
		expect(payload).toMatchObject({ title: 'Abgestaubt!', description: null });
	});
});

describe('stockAddedText', () => {
	const items = [
		{ id: 's1', title: 'Abgestaubt! (Kosmos)', storedAt: 'Attic, box 3' },
		{ id: 's2', title: 'Kite', storedAt: null }
	];
	const said = (locale: 'en' | 'de', result: object) =>
		stockAddedText(createTranslator(locale), parseStockAdded(result), 'Typed', items);

	it.each([
		[
			's1',
			1,
			'One more of “Abgestaubt! (Kosmos)” · Attic, box 3',
			'Noch eins von „Abgestaubt! (Kosmos)“ · Attic, box 3'
		],
		['s2', 1, 'One more of “Kite”', 'Noch eins von „Kite“'],
		[
			's1',
			3,
			'3 more of “Abgestaubt! (Kosmos)” · Attic, box 3',
			'3 weitere von „Abgestaubt! (Kosmos)“ · Attic, box 3'
		],
		['s2', 12, '12 more of “Kite”', '12 weitere von „Kite“']
	])(
		'names the raised box %s by %i as stored, never as typed',
		async (stockItemId, raisedBy, en, de) => {
			await loadCatalog('de');
			expect(said('en', { stockItemId, raisedBy })).toBe(en);
			expect(said('de', { stockItemId, raisedBy })).toBe(de);
		}
	);

	it('names a new item as typed, also for a result kept before there were raises', () => {
		expect(said('en', { stockItemId: 's2', raisedBy: null })).toBe('In the stock: Typed');
		expect(said('en', { stockItemId: 's2' })).toBe('In the stock: Typed');
	});

	it('says only that it is saved when the raised box is not on the page', () => {
		expect(said('en', { stockItemId: 'gone', raisedBy: 1 })).toBe('Saved');
	});
});
