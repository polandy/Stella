import { unexpectedLog } from '../testing';
import { beforeEach, describe, expect, it } from 'bun:test';
import { inEnglish } from '../../../i18n/phrase';
import { InvalidGiftError } from './gifts';
import {
	addStockItem,
	editStockItem,
	entryOf,
	listStock,
	removeStockItem,
	StockItemGoneError,
	type StockContent,
	type StockDeps,
	type StockItem,
	type StockPiece,
	type StockRead
} from './stock';

// The gift stock (docs/dev/02 §2.25.17) over an in-memory port; today is 2026-11-18.

const ANDY = { userId: 'andy', householdId: 'h1' };
const JULIA = { userId: 'julia', householdId: 'h1' };
const NOW = Date.parse('2026-11-18T10:00:00Z');

let items: Map<string, StockRead>;
let removed: string[];
let deps: StockDeps;
let counter: number;
let pieces: StockPiece[];

beforeEach(() => {
	items = new Map();
	removed = [];
	counter = 0;
	pieces = [];
	deps = {
		log: unexpectedLog,
		stock: {
			async insert(item) {
				items.set(item.id, { item, hidden: 0, assigned: 0, given: 0, photoId: null });
			},
			async listVisibleTo() {
				return [...items.values()];
			},
			async findVisibleTo(_viewer, id) {
				return items.get(id) ?? null;
			},
			async update(_household, item) {
				const read = items.get(item.id)!;
				items.set(item.id, { ...read, item });
			},
			async remove(_household, id) {
				removed.push(id);
				items.delete(id);
				return null;
			},
			async piecesVisibleTo() {
				return pieces;
			}
		},
		media: { delete: unexpected },
		ids: { next: () => `s${++counter}` },
		clock: { now: () => NOW }
	};
});

/** No picture is touched here: `stock-picture.test.ts` has them over the real rows. */
function unexpected(): never {
	throw new Error('A stock item without a picture touched one');
}

const lego: StockContent = {
	title: ' Lego fire station ',
	note: null,
	url: null,
	count: 3,
	visibility: 'shared'
};

/** The English message a refusal carries. */
async function refusal(run: () => Promise<unknown>): Promise<string> {
	try {
		await run();
	} catch (error) {
		if (error instanceof InvalidGiftError || error instanceof StockItemGoneError)
			return inEnglish(error.phrase);
		throw error;
	}
	throw new Error('expected a refusal');
}

describe('addStockItem', () => {
	it('stores the item for the household, its title trimmed, today as noted', async () => {
		const { stockItemId } = await addStockItem(deps, ANDY, {
			...lego,
			value: 30,
			ageFrom: 6,
			ageTo: null,
			boughtOn: '2026-11-18',
			boughtAt: ' Toy shop ',
			storedAt: 'Attic'
		});
		expect(items.get(stockItemId)?.item).toEqual({
			id: 's1',
			householdId: 'h1',
			createdBy: 'andy',
			visibility: 'shared',
			title: 'Lego fire station',
			note: null,
			url: null,
			value: 30,
			count: 3,
			ageFrom: 6,
			ageTo: null,
			boughtOn: '2026-11-18',
			boughtAt: 'Toy shop',
			storedAt: 'Attic',
			ean: null,
			description: null,
			createdAt: NOW,
			updatedAt: NOW
		} satisfies StockItem);
	});

	it('needs a title only: the rest left out is none', async () => {
		const { stockItemId } = await addStockItem(deps, ANDY, { ...lego, count: 1 });
		const { item } = items.get(stockItemId)!;
		expect([
			item.value,
			item.ageFrom,
			item.ageTo,
			item.boughtOn,
			item.boughtAt,
			item.storedAt
		]).toEqual([null, null, null, null, null, null]);
	});

	it.each([
		['no title', { title: '  ' }, 'A gift needs a name.'],
		['no count', { count: 0 }, 'Enter how many, from 1 to 99.'],
		['too many', { count: 100 }, 'Enter how many, from 1 to 99.'],
		['a part count', { count: 1.5 }, 'Enter how many, from 1 to 99.'],
		['a negative count', { count: -2 }, 'Enter how many, from 1 to 99.'],
		['an age of 0', { ageFrom: 0 }, 'Enter an age from 1 to 150.'],
		['an age past 150', { ageTo: 151 }, 'Enter an age from 1 to 150.'],
		[
			'ages the wrong way round',
			{ ageFrom: 8, ageTo: 6 },
			'The second age must not be below the first.'
		],
		[
			'a day after today',
			{ boughtOn: '2026-11-19' },
			'The day it was bought cannot be in the future.'
		],
		['no such day', { boughtOn: '2026-02-30' }, 'There is no 2026-02-30.'],
		['a link that is none', { url: 'javascript:alert(1)' }, 'The link must be a web address.']
	] as const)('refuses %s and stores nothing', async (_name, over, message) => {
		expect(await refusal(() => addStockItem(deps, ANDY, { ...lego, ...over }))).toBe(message);
		expect(items.size).toBe(0);
	});

	it('takes the edge values: 1 and 99 pieces, ages 1 to 150, one age alone, bought today', async () => {
		await addStockItem(deps, ANDY, { ...lego, count: 1, ageFrom: 1, ageTo: 150 });
		await addStockItem(deps, ANDY, {
			...lego,
			count: 99,
			ageFrom: 6,
			ageTo: 6,
			boughtOn: '2026-11-18'
		});
		await addStockItem(deps, ANDY, { ...lego, ageFrom: null, ageTo: 12 });
		expect([...items.values()].map((r) => [r.item.count, r.item.ageFrom, r.item.ageTo])).toEqual([
			[1, 1, 150],
			[99, 6, 6],
			[3, null, 12]
		]);
	});
});

describe('entryOf: what a member is shown', () => {
	const read = (over: Partial<StockRead>, count = 3): StockRead => ({
		item: { ...(items.get('x')?.item as StockItem), id: 'x', count } as StockItem,
		hidden: 0,
		assigned: 0,
		given: 0,
		photoId: null,
		...over
	});

	it('counts every piece free while none is handed out', () => {
		expect(entryOf(read({}))).toMatchObject({ count: 3, free: 3, assigned: 0, usedUp: false });
	});

	it('leaves the pieces hidden from the member out of the count, never out of the free ones', () => {
		expect(entryOf(read({ hidden: 1, assigned: 1 }))).toMatchObject({
			count: 2,
			free: 1,
			assigned: 1
		});
	});

	it('is used up once nothing is free and every piece it sees is given', () => {
		expect(entryOf(read({ assigned: 3, given: 3 })).usedUp).toBe(true);
		expect(entryOf(read({ assigned: 3, given: 2 })).usedUp).toBe(false);
		expect(entryOf(read({ assigned: 2, given: 2 })).usedUp).toBe(false);
	});

	it('never hands the stored count or the household on to the member', () => {
		const entry = entryOf(read({ hidden: 2 }));
		expect(entry.count).toBe(1);
		expect('householdId' in entry).toBe(false);
	});
});

describe('editStockItem', () => {
	async function stocked(over: Partial<StockRead> = {}, author = ANDY) {
		const { stockItemId } = await addStockItem(deps, author, lego);
		items.set(stockItemId, { ...items.get(stockItemId)!, ...over });
		return stockItemId;
	}

	it('rewrites what it says and stamps the change', async () => {
		const id = await stocked();
		await editStockItem(deps, JULIA, { ...lego, stockItemId: id, title: 'Lego police', count: 4 });
		expect(items.get(id)?.item).toMatchObject({
			title: 'Lego police',
			count: 4,
			createdBy: 'andy'
		});
	});

	it('lets only its author change who sees it', async () => {
		const id = await stocked();
		await editStockItem(deps, JULIA, { ...lego, stockItemId: id, visibility: 'private' });
		expect(items.get(id)?.item.visibility).toBe('shared');
		await editStockItem(deps, ANDY, { ...lego, stockItemId: id, visibility: 'private' });
		expect(items.get(id)?.item.visibility).toBe('private');
	});

	it('refuses a count below the pieces handed out, naming how many', async () => {
		const id = await stocked({ assigned: 2 });
		expect(
			await refusal(() => editStockItem(deps, ANDY, { ...lego, stockItemId: id, count: 1 }))
		).toBe('2 are already assigned.');
		expect(items.get(id)?.item.count).toBe(3);
	});

	it('takes the count down to exactly the pieces handed out', async () => {
		const id = await stocked({ assigned: 2 });
		await editStockItem(deps, ANDY, { ...lego, stockItemId: id, count: 2 });
		expect(items.get(id)?.item.count).toBe(2);
	});

	it('keeps the pieces hidden from the editor counted on top of what they see', async () => {
		const id = await stocked({ hidden: 1 });
		// They are shown 2 of the 3; raising it to 3 means one more bought.
		await editStockItem(deps, JULIA, { ...lego, stockItemId: id, count: 3 });
		expect(items.get(id)?.item.count).toBe(4);
	});

	it('takes the count up to 99 stored, pieces hidden from the editor included', async () => {
		const id = await stocked({ hidden: 1 });
		await editStockItem(deps, JULIA, { ...lego, stockItemId: id, count: 98 });
		expect(items.get(id)?.item.count).toBe(99);
	});

	it('refuses a count that would store more than 99 with the hidden pieces, and keeps the item', async () => {
		const id = await stocked({ hidden: 2 });
		expect(
			await refusal(() => editStockItem(deps, JULIA, { ...lego, stockItemId: id, count: 98 }))
		).toBe('Enter how many, from 1 to 99.');
		expect(items.get(id)?.item.count).toBe(3);
	});

	it('refuses an item the member cannot see', async () => {
		expect(await refusal(() => editStockItem(deps, ANDY, { ...lego, stockItemId: 'gone' }))).toBe(
			'This item is no longer in the stock.'
		);
	});
});

describe('removeStockItem and listStock', () => {
	it('removes an item the member sees', async () => {
		const { stockItemId } = await addStockItem(deps, ANDY, lego);
		await removeStockItem(deps, JULIA, { stockItemId });
		expect(removed).toEqual([stockItemId]);
	});

	it('refuses one the member cannot see and removes nothing', async () => {
		expect(await refusal(() => removeStockItem(deps, ANDY, { stockItemId: 'gone' }))).toBe(
			'This item is no longer in the stock.'
		);
		expect(removed).toEqual([]);
	});

	it('lists the stock as entries', async () => {
		await addStockItem(deps, ANDY, lego);
		expect(
			(await listStock(deps, { id: 'andy', householdId: 'h1' })).map((e) => [e.title, e.free])
		).toEqual([['Lego fire station', 3]]);
	});

	it('gives each entry only the pieces of its own item', async () => {
		const { stockItemId: legoId } = await addStockItem(deps, ANDY, lego);
		const { stockItemId: kiteId } = await addStockItem(deps, ANDY, { ...lego, title: 'Kite' });
		const piece = (stockItemId: string, giftId: string): StockPiece => ({
			stockItemId,
			giftId,
			contactId: `c-${giftId}`,
			contactName: giftId,
			avatarPhotoId: null,
			state: 'bought',
			when: null,
			givenOn: null
		});
		pieces = [piece(kiteId, 'k1'), piece(legoId, 'l1'), piece(kiteId, 'k2')];
		const entries = await listStock(deps, { id: 'andy', householdId: 'h1' });
		expect(entries.map((e) => [e.title, e.pieces.map((p) => p.giftId)])).toEqual([
			['Lego fire station', ['l1']],
			['Kite', ['k1', 'k2']]
		]);
	});
});

describe('the product code', () => {
	const added = async (ean: string | null = null) => {
		const { stockItemId } = await addStockItem(deps, ANDY, { ...lego, ean });
		return items.get(stockItemId)!.item.ean;
	};

	it('is stored as its digits, a UPC-A as an EAN-13', async () => {
		expect(await added(' 4 002051 741938 ')).toBe('4002051741938');
		expect(await added('746775036744')).toBe('0746775036744');
	});

	it('is null when none is given or the field is empty', async () => {
		const { stockItemId } = await addStockItem(deps, ANDY, lego);
		expect(items.get(stockItemId)!.item.ean).toBeNull();
		expect(await added(null)).toBeNull();
		expect(await added('  ')).toBeNull();
	});

	it('is refused when the check digit does not fit, and nothing is written', async () => {
		const refused = addStockItem(deps, ANDY, { ...lego, ean: '4002051741939' });
		await expect(refused).rejects.toBeInstanceOf(InvalidGiftError);
		await expect(refused).rejects.toThrow(
			'The last digit does not fit the others: a typo? Check the number or clear the field.'
		);
		expect(items.size).toBe(0);
	});

	it('is refused as no code when it is not 8, 12 or 13 digits, and nothing is written', async () => {
		for (const bad of ['lego', '123', '40020517419']) {
			const refused = addStockItem(deps, ANDY, { ...lego, ean: bad });
			await expect(refused).rejects.toBeInstanceOf(InvalidGiftError);
			await expect(refused).rejects.toThrow(
				'A product code has 8, 12 or 13 digits. Check the number or clear the field.'
			);
		}
		expect(items.size).toBe(0);
	});

	it('is set and cleared by an edit', async () => {
		const { stockItemId } = await addStockItem(deps, ANDY, lego);
		await editStockItem(deps, ANDY, { ...lego, stockItemId, ean: '4002051741938' });
		expect(items.get(stockItemId)!.item.ean).toBe('4002051741938');
		await editStockItem(deps, ANDY, { ...lego, stockItemId, ean: null });
		expect(items.get(stockItemId)!.item.ean).toBeNull();
	});
});

describe('an edit that says nothing of the code and the description', () => {
	it('keeps both, and an empty one still clears its own only', async () => {
		const both = { ean: '4002051741938', description: 'Ages 6+' };
		const { stockItemId } = await addStockItem(deps, ANDY, { ...lego, ...both });
		const stored = () => {
			const { count, ean, description } = items.get(stockItemId)!.item;
			return { count, ean, description };
		};
		await editStockItem(deps, ANDY, { ...lego, stockItemId, count: 4 });
		expect(stored()).toEqual({ count: 4, ...both });
		await editStockItem(deps, ANDY, { ...lego, stockItemId, ean: '' });
		expect(stored()).toEqual({ count: 3, ean: null, description: 'Ages 6+' });
	});
});

describe('the description', () => {
	const stored = async (description: string | null = null) => {
		const { stockItemId } = await addStockItem(deps, ANDY, { ...lego, description });
		return items.get(stockItemId)!.item.description;
	};

	it('is kept as typed up to 600 characters, line breaks and angle brackets too', async () => {
		expect(await stored('a'.repeat(600))).toBe('a'.repeat(600));
		expect(await stored(' a\nb <i> ')).toBe('a\nb <i>');
		expect(await stored('a\r\n' + 'b'.repeat(598))).toBe('a\n' + 'b'.repeat(598));
	});

	it('is null when none is given or only blanks', async () => {
		const { stockItemId } = await addStockItem(deps, ANDY, lego);
		expect(items.get(stockItemId)!.item.description).toBeNull();
		expect(await stored(null)).toBeNull();
		expect(await stored('  ')).toBeNull();
	});

	it('is refused over 600 characters, naming the limit, and nothing is written', async () => {
		const refused = addStockItem(deps, ANDY, { ...lego, description: 'a'.repeat(601) });
		await expect(refused).rejects.toBeInstanceOf(InvalidGiftError);
		await expect(refused).rejects.toThrow('A description takes at most 600 characters.');
		expect(items.size).toBe(0);
	});

	it('is set and cleared by an edit', async () => {
		const { stockItemId } = await addStockItem(deps, ANDY, lego);
		await editStockItem(deps, ANDY, { ...lego, stockItemId, description: 'Ages 6+' });
		expect(items.get(stockItemId)!.item.description).toBe('Ages 6+');
		await editStockItem(deps, ANDY, { ...lego, stockItemId, description: '' });
		expect(items.get(stockItemId)!.item.description).toBeNull();
	});
});
