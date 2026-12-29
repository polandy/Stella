import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { RECEIPT_RETENTION_MS } from '../../../commands/retention';
import * as schema from '../../db/schema';
import { createServices } from '../../services/app-services';
import { changeSetDb, commandWith } from '../testing/change-set-db';
import { dispatchCommand } from '../commands/dispatch';
import { InvalidGiftError } from './gifts';
import {
	addStockItem,
	entryOf,
	stockItemToRaise,
	type StockContent,
	type StockItem
} from './stock';
import { takeBackRaise } from './stock-raise';

// The same product code again (docs/dev/02 §2.25.17), over the real reads: a raise never reveals or changes an item its author is not shown.

const A = { userId: 'u1', householdId: 'h1' };
const B = { userId: 'u2', householdId: 'h1' };
const CODE = '4002051741938';
const DAY = 24 * 60 * 60 * 1000;
const BAD_COUNT = 'Enter how many, from 1 to 99.';

let world: ReturnType<typeof changeSetDb>;
beforeEach(() => {
	world = changeSetDb(createServices);
	// Lea is member A's own person, so a piece for her can be a surprise for A.
	world.db.update(schema.user).set({ selfContactId: 'lea' }).where(eq(schema.user.id, 'u1')).run();
});

const deps = () => world.services.gifts.stockDeps;
const stored = () => world.db.select().from(schema.giftStockItem).all();
const one = (id: string) => stored().find((item) => item.id === id);

const game: StockContent = {
	title: 'Abgestaubt!',
	note: null,
	url: null,
	count: 1,
	ean: CODE,
	visibility: 'shared'
};
const add = (over: Partial<StockContent> = {}, by = A, issuedAt?: number) =>
	addStockItem(deps(), by, { ...game, ...over }, issuedAt);

function box(id: string, over: Partial<StockItem> = {}) {
	world.db
		.insert(schema.giftStockItem)
		.values({
			id,
			householdId: 'h1',
			createdBy: 'u2',
			title: id,
			count: 1,
			ean: CODE,
			createdAt: 1000,
			updatedAt: 1000,
			...over
		})
		.run();
}

/** A piece of `stockItemId` for Lea, by member B; a surprise for member A with `hidden`. */
function piece(id: string, stockItemId: string, hidden: boolean) {
	world.db
		.insert(schema.gift)
		.values({
			id,
			contactId: 'lea',
			createdBy: 'u2',
			state: 'bought',
			title: 'piece',
			hiddenFromRecipient: hidden ? 1 : 0,
			stockItemId
		})
		.run();
}

describe('adding a code the stock already carries', () => {
	it('raises that item and keeps everything it says', async () => {
		const first = await add({ storedAt: 'Attic', note: 'Second shelf', value: 20 });
		expect(first.raisedBy).toBeNull();
		const before = one(first.stockItemId)!;
		world.clock.advance(5000);

		const again = await add({
			title: 'Another title',
			storedAt: 'Cellar',
			note: 'x',
			value: 5,
			boughtOn: '2026-12-01',
			description: 'New words'
		});

		expect(again).toEqual({ stockItemId: first.stockItemId, raisedBy: 1 });
		expect(stored()).toEqual([{ ...before, count: 2, updatedAt: before.updatedAt + 5000 }]);
	});

	it('raises by as many as were added, whoever added them and however the code is written', async () => {
		const { stockItemId } = await add({ count: 2 });
		expect(await add({ count: 3, ean: ' 4 002051 741938 ' }, B)).toEqual({
			stockItemId,
			raisedBy: 3
		});
		expect(one(stockItemId)?.count).toBe(5);
	});

	it('matches a UPC-A with the EAN-13 it is stored as', async () => {
		const { stockItemId } = await add({ ean: '746775036744' });
		expect(await add({ ean: '0746775036744' })).toEqual({ stockItemId, raisedBy: 1 });
	});

	it('takes the count up to 99 and refuses one more, writing nothing', async () => {
		box('full', { count: 97 });
		expect(await add({ count: 2 })).toEqual({ stockItemId: 'full', raisedBy: 2 });
		const before = stored();
		world.clock.advance(5000);
		const refused = add({ count: 1 });
		await expect(refused).rejects.toBeInstanceOf(InvalidGiftError);
		await expect(refused).rejects.toThrow(BAD_COUNT);
		expect(stored()).toEqual(before);
	});

	it('refuses 98 and 2, the count staying 98', async () => {
		box('full', { count: 98 });
		await expect(add({ count: 2 })).rejects.toThrow(BAD_COUNT);
		expect(stored().map((item) => item.count)).toEqual([98]);
	});

	it('checks what is sent as any add does, before it raises', async () => {
		box('there');
		await expect(add({ title: ' ' })).rejects.toThrow('A gift needs a name.');
		await expect(add({ count: 0 })).rejects.toThrow(BAD_COUNT);
		expect(one('there')?.count).toBe(1);
	});

	it('raises the newest of several', async () => {
		box('z-older', { createdAt: 1000 });
		box('a-newer', { createdAt: 2000 });
		expect(await add()).toEqual({ stockItemId: 'a-newer', raisedBy: 1 });
		expect(one('z-older')?.count).toBe(1);
	});

	it('raises an item with every piece given away: it has one free again', async () => {
		box('used');
		piece('g1', 'used', false);
		expect(await add({}, B)).toEqual({ stockItemId: 'used', raisedBy: 1 });
	});

	it('never raises without a code, nor for another code', async () => {
		box('coded');
		box('bare', { ean: null, title: 'Abgestaubt!' });
		for (const ean of [null, '  ', '4005556264469'])
			expect((await add({ ean })).raisedBy).toBeNull();
		const { ean: _none, ...codeless } = game;
		expect((await addStockItem(deps(), A, codeless)).raisedBy).toBeNull();
		expect(stored()).toHaveLength(6);
		expect([one('coded')?.count, one('bare')?.count]).toEqual([1, 1]);
	});
});

describe('a raise and who sees what', () => {
	it('never raises a shared item for a private add, nor the reverse', async () => {
		const shared = await add();
		const own = await add({ visibility: 'private' });
		expect(own.raisedBy).toBeNull();
		expect(await add()).toEqual({ stockItemId: shared.stockItemId, raisedBy: 1 });
		expect(await add({ visibility: 'private' })).toEqual({
			stockItemId: own.stockItemId,
			raisedBy: 1
		});
		expect(stored().map((item) => [item.visibility, item.count])).toEqual([
			['shared', 2],
			['private', 2]
		]);
	});

	it.each(['shared', 'private'] as const)(
		'answers a %s add as if another member’s private item were not there',
		async (visibility) => {
			const without = await add({ visibility });
			world = changeSetDb(createServices);
			box('secret', { visibility: 'private' });
			expect(await add({ visibility })).toEqual(without);
			expect(without.raisedBy).toBeNull();
			expect(one('secret')).toMatchObject({ count: 1, updatedAt: 1000 });
		}
	);

	it('does not raise a box whose every piece is a surprise for the one adding', async () => {
		box('all-surprise');
		piece('g1', 'all-surprise', true);
		const { stockItemId, raisedBy } = await add();
		expect(raisedBy).toBeNull();
		expect(stockItemId).not.toBe('all-surprise');
		expect(one('all-surprise')).toMatchObject({ count: 1, updatedAt: 1000 });
		// Its giver is shown the box, but the newer one, which both see, is raised.
		expect((await add({}, B)).stockItemId).toBe(stockItemId);
	});

	it('raises a box with one hidden and one free piece, and shows the hidden one no more than before', async () => {
		box('mixed', { count: 2 });
		piece('g1', 'mixed', true);
		expect(await add()).toEqual({ stockItemId: 'mixed', raisedBy: 1 });
		expect(one('mixed')?.count).toBe(3);
		const read = await deps().stock.findVisibleTo({ id: 'u1', householdId: 'h1' }, 'mixed');
		expect(entryOf(read!)).toMatchObject({ count: 2, free: 2, assigned: 0 });
	});

	it('does not raise another household’s item', async () => {
		world.db.insert(schema.household).values({ id: 'h2', name: 'Other' }).run();
		world.db
			.insert(schema.user)
			.values({ id: 'u9', householdId: 'h2', email: 'u9@x.test', name: 'u9' })
			.run();
		box('theirs', { householdId: 'h2', createdBy: 'u9' });
		expect((await add()).raisedBy).toBeNull();
		expect(one('theirs')?.count).toBe(1);
	});
});

describe('stockItemToRaise', () => {
	it('is none for a code that does not read, rather than a refusal', async () => {
		box('there');
		const viewer = { id: 'u1', householdId: 'h1' };
		const found = (ean: string | null) =>
			stockItemToRaise(deps().stock, viewer, { ean, visibility: 'shared' });
		expect((await found(CODE))?.item.id).toBe('there');
		expect([await found('4002051741939'), await found('lego'), await found(null)]).toEqual([
			null,
			null,
			null
		]);
	});
});

describe('taking a raise back', () => {
	const back = (by: number, stockItemId = 'box', actor = A) =>
		takeBackRaise(deps(), actor, { stockItemId, by });

	it('lowers the stored count and nothing else', async () => {
		box('box', { count: 5 });
		expect(await back(2)).toBe(true);
		expect(one('box')).toMatchObject({ title: 'box', count: 3, createdAt: 1000 });
	});

	it('takes back exactly as many as are free, never more', async () => {
		box('box', { count: 3 });
		piece('g1', 'box', false);
		expect(await back(3)).toBe(false);
		expect(one('box')).toMatchObject({ count: 3, updatedAt: 1000 });
		expect(await back(2)).toBe(true);
		expect(one('box')?.count).toBe(1);
	});

	it('does not count a piece hidden from the member as free, and leaves them one they see', async () => {
		box('box', { count: 3 });
		piece('g1', 'box', true);
		expect(await back(2)).toBe(false);
		expect(await back(1)).toBe(true);
		expect(one('box')?.count).toBe(2);
	});

	it('leaves an item alone that is gone or no longer shown to the member', async () => {
		box('box', { count: 3, visibility: 'private' });
		expect([await back(1), await back(1, 'gone')]).toEqual([false, false]);
		expect(one('box')?.count).toBe(3);
	});
});

describe('the day an item was captured', () => {
	const created = async (offset: number | null) => {
		const now = world.clock.now();
		const { stockItemId } = await add({}, A, offset === null ? undefined : now + offset);
		const item = one(stockItemId)!;
		expect(item.updatedAt).toBe(now);
		return item.createdAt - now;
	};

	it.each([
		['two days ago: then', -2 * DAY, -2 * DAY],
		['this very moment: now', 0, 0],
		['a minute ahead of the clock: now', 60_000, 0],
		['exactly 90 days ago: then', -RECEIPT_RETENTION_MS, -RECEIPT_RETENTION_MS],
		['a millisecond more than 90 days ago: now', -RECEIPT_RETENTION_MS - 1, 0],
		['91 days ago: now', -91 * DAY, 0],
		['at no known time: now', null, 0]
	])('issued %s', async (_name, offset, expected) => {
		expect(await created(offset)).toBe(expected);
	});

	it('is the one a kept command carries, once Stella takes it', async () => {
		const issuedAt = world.clock.now() - 2 * DAY;
		const payload = {
			...{ ...game, value: null, ageFrom: null, ageTo: null, boughtOn: null },
			...{ boughtAt: null, storedAt: null, ean: CODE, description: null }
		};
		const outcome = await dispatchCommand(
			world.commandDeps,
			{ ...A, locale: 'en' },
			{ ...commandWith('stock.add', payload), issuedAt }
		);
		expect(outcome).toMatchObject({ status: 'applied', result: { raisedBy: null } });
		expect(stored().map((item) => item.createdAt)).toEqual([issuedAt]);
	});

	it('stays the first one through a raise, however that was issued', async () => {
		const first = world.clock.now();
		const { stockItemId } = await add();
		world.clock.advance(2 * DAY);
		await add({}, A, first - DAY);
		expect(one(stockItemId)).toMatchObject({
			count: 2,
			createdAt: first,
			updatedAt: first + 2 * DAY
		});
	});

	it('is told as the calendar day it was added on', async () => {
		box('box', { createdAt: Date.UTC(2026, 10, 18, 10) });
		const read = await deps().stock.findVisibleTo({ id: 'u1', householdId: 'h1' }, 'box');
		expect(entryOf(read!).addedOn).toBe('2026-11-18');
	});
});
