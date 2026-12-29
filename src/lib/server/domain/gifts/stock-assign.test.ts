import { beforeEach, describe, expect, it } from 'bun:test';
import type { PartialDate } from '../../../dates/partial-date';
import { inEnglish } from '../../../i18n/phrase';
import type { Viewer } from '../../access/visibility';
import { ContactGoneError } from '../contacts/require-visible';
import { fakeKinship, fakeOwnPeople } from '../shared/idea-on-person.fixture';
import { markGiftBought } from './bought';
import { fakeGifts } from './gifts.fixture';
import { InvalidGiftError, markGiftGiven } from './gifts';
import { assignFromStock, type AssignFromStockInput, type StockAssignDeps } from './stock-assign';
import { StockItemGoneError, type StockItem, type StockPiece } from './stock';

// Assigning a piece from the stock (docs/dev/02 §2.25.17): an ordinary bought gift per person, the pieces counted from the gifts; today is 2026-12-20.

const ANDY = { userId: 'andy', householdId: 'h1' };
const JULIA = { userId: 'julia', householdId: 'h1' };
// Julia's own person: a piece for her is a surprise kept from her (D23).
const JULIA_P = 'julia-p';
// Andy's private contact, out of Julia's view.
const SECRET = 'secret';

const BIRTHS: Record<string, PartialDate | null> = {
	mia: { value: '2019-02-14', precision: 'full' },
	noah: { value: '--01-12', precision: 'month_day' },
	lea: null,
	[JULIA_P]: { value: '1990-05-01', precision: 'full' },
	[SECRET]: null
};

let gifts: ReturnType<typeof fakeGifts>;
let items: Map<string, StockItem>;
let deps: StockAssignDeps;
let counter: number;

const lego = (over: Partial<StockItem> = {}): StockItem => ({
	id: 'st-1',
	householdId: 'h1',
	createdBy: 'andy',
	visibility: 'shared',
	title: 'Lego fire station',
	note: 'Box 3',
	url: 'https://shop.example/lego',
	value: 30,
	count: 3,
	ageFrom: 6,
	ageTo: null,
	boughtOn: '2026-11-02',
	boughtAt: 'Toy shop',
	storedAt: 'Attic',
	ean: null,
	description: null,
	createdAt: 1,
	updatedAt: 1,
	...over
});

beforeEach(() => {
	const own = new Map([[JULIA_P, 'julia']]);
	gifts = fakeGifts(() => null, own);
	items = new Map([['st-1', lego()]]);
	counter = 0;
	const seen = async (viewer: Viewer, itemId: string) => {
		const pieces = [...gifts.rows.values()].filter((g) => g.stockItemId === itemId);
		const visible = [];
		for (const g of pieces)
			if (await gifts.findVisibleTo(viewer, g.contactId, g.id)) visible.push(g);
		return { all: pieces, visible };
	};
	deps = {
		gifts,
		ownPeople: fakeOwnPeople(own),
		kinship: fakeKinship(),
		contacts: {
			async findByIdVisibleTo(viewer, id) {
				if (!(id in BIRTHS) || (id === SECRET && viewer.id !== 'andy')) return null;
				const birth = BIRTHS[id];
				return {
					id,
					displayName: id.charAt(0).toUpperCase() + id.slice(1),
					recordedBirth: birth?.value ?? null,
					birthDatePrecision: birth?.precision ?? 'full'
				} as never;
			}
		},
		stock: {
			async insert() {},
			async listVisibleTo() {
				return [];
			},
			async findVisibleTo(viewer, id) {
				const item = items.get(id);
				if (!item || (item.visibility === 'private' && item.createdBy !== viewer.id)) return null;
				const { all, visible } = await seen(viewer, id);
				return {
					item,
					hidden: all.length - visible.length,
					assigned: visible.length,
					given: visible.filter((g) => g.state === 'given').length,
					photoId: null
				};
			},
			async update() {},
			async remove() {
				return null;
			},
			async piecesVisibleTo(viewer, ids) {
				const out: StockPiece[] = [];
				for (const id of ids)
					for (const g of (await seen(viewer, id)).visible)
						out.push({
							stockItemId: id,
							giftId: g.id,
							contactId: g.contactId,
							contactName: g.contactId,
							avatarPhotoId: null,
							state: g.state,
							when: g.when,
							givenOn: g.givenOn
						});
				return out;
			}
		},
		ids: { next: () => `gift-${++counter}` },
		clock: { now: () => Date.UTC(2026, 11, 20, 9) }
	};
});

const assign = (over: Partial<AssignFromStockInput> = {}, actor = ANDY) =>
	assignFromStock(deps, actor, {
		stockItemId: 'st-1',
		contactIds: ['mia'],
		occasion: 'birthday',
		...over
	});

async function refusal(promise: Promise<unknown>): Promise<string> {
	try {
		await promise;
	} catch (error) {
		if (error instanceof InvalidGiftError || error instanceof StockItemGoneError)
			return inEnglish(error.phrase);
		throw error;
	}
	throw new Error('expected a refusal');
}

describe('assignFromStock', () => {
	it('makes an ordinary bought gift that copies the item and names it', async () => {
		const { giftIds } = await assign();
		expect(giftIds).toEqual(['gift-1']);
		expect(gifts.rows.get('gift-1')).toMatchObject({
			contactId: 'mia',
			createdBy: 'andy',
			visibility: 'shared',
			hiddenFromRecipient: false,
			state: 'bought',
			title: 'Lego fire station',
			note: 'Box 3',
			url: 'https://shop.example/lego',
			value: 30,
			storedAt: 'Attic',
			stockItemId: 'st-1',
			givenOn: null,
			groupId: null,
			when: { kind: 'at_age', age: 8 },
			giverContactId: null,
			giverIsHousehold: false
		});
	});

	it('gives each person picked a gift of their own, each with their own day', async () => {
		const { giftIds } = await assign({ contactIds: ['mia', 'noah', 'mia'] });
		expect(giftIds).toEqual(['gift-1', 'gift-2']);
		expect(gifts.rows.get('gift-1')?.when).toEqual({ kind: 'at_age', age: 8 });
		expect(gifts.rows.get('gift-2')?.when).toEqual({ kind: 'on_date', on: '2027-01-12' });
	});

	it('writes Christmas Eve or now as the when', async () => {
		await assign({ occasion: 'christmas' });
		await assign({ contactIds: ['noah'], occasion: 'now' });
		expect(gifts.rows.get('gift-1')?.when).toEqual({ kind: 'on_date', on: '2026-12-24' });
		expect(gifts.rows.get('gift-2')?.when).toBeNull();
	});

	it('takes the chosen givers, and refuses the recipient as their own giver', async () => {
		await assign({ giver: { contactId: 'noah' } });
		expect(gifts.rows.get('gift-1')).toMatchObject({ giverContactId: 'noah', giverName: 'Noah' });
		expect(await refusal(assign({ contactIds: ['noah'], giver: { contactId: 'noah' } }))).toBe(
			'A gift cannot come from the person it is for.'
		);
	});

	it('refuses more people than are free, and an item with nothing free', async () => {
		items.set('st-1', lego({ count: 1 }));
		expect(await refusal(assign({ contactIds: ['mia', 'noah'] }))).toBe('Only 1 is still free.');
		await assign();
		expect(await refusal(assign({ contactIds: ['noah'] }))).toBe('Nothing of it is free any more.');
		expect(gifts.rows.size).toBe(1);
	});

	it('refuses a second open piece for the same person, but not once the first is given', async () => {
		await assign();
		expect(await refusal(assign())).toBe('Mia already has one.');
		await markGiftGiven(deps, ANDY, {
			contactId: 'mia',
			giftId: 'gift-1',
			givenOn: '2026-12-20',
			occasion: null
		});
		expect((await assign({ occasion: 'now' })).giftIds).toEqual(['gift-2']);
	});

	it('refuses a birthday for someone without one on record, and stores nothing for the others', async () => {
		expect(await refusal(assign({ contactIds: ['mia', 'lea'] }))).toBe(
			'Lea has no birthday on record: choose Christmas or Now.'
		);
		expect(gifts.rows.size).toBe(0);
	});

	it('refuses nobody at all', async () => {
		expect(await refusal(assign({ contactIds: [] }))).toBe('Choose whom it is for.');
	});

	it('refuses a person or an item out of the member’s view', async () => {
		await expect(assign({ contactIds: [SECRET], occasion: 'now' }, JULIA)).rejects.toBeInstanceOf(
			ContactGoneError
		);
		items.set('st-1', lego({ visibility: 'private' }));
		expect(await refusal(assign({}, JULIA))).toBe('This item is no longer in the stock.');
	});

	it('keeps a shared piece for another member’s own person from them (D23), never from themselves', async () => {
		await assign({ contactIds: [JULIA_P] });
		expect(gifts.rows.get('gift-1')?.hiddenFromRecipient).toBe(true);
		await assign({ contactIds: [JULIA_P], occasion: 'now' }, JULIA);
		expect(gifts.rows.get('gift-2')?.hiddenFromRecipient).toBe(false);
	});

	it('gives a private item’s piece its privacy, never a surprise', async () => {
		items.set('st-1', lego({ visibility: 'private' }));
		await assign({ contactIds: [JULIA_P] });
		expect(gifts.rows.get('gift-1')).toMatchObject({
			visibility: 'private',
			hiddenFromRecipient: false
		});
	});

	it('counts a piece kept from the member out of what is free for them', async () => {
		items.set('st-1', lego({ count: 2 }));
		await assign({ contactIds: [JULIA_P] });
		// Julia sees one piece, free; Andy sees one assigned and one free.
		expect((await assign({ contactIds: ['noah'], occasion: 'now' }, JULIA)).giftIds).toEqual([
			'gift-2'
		]);
		expect(await refusal(assign({ contactIds: ['mia'] }))).toBe('Nothing of it is free any more.');
	});
});

describe('a present from the stock', () => {
	it('is not made an idea again: it goes back to the stock instead', async () => {
		await assign();
		expect(
			await refusal(
				markGiftBought(deps, ANDY, { contactId: 'mia', giftId: 'gift-1', bought: false })
			)
		).toBe('A present from the stock goes back to the stock instead.');
	});
});
