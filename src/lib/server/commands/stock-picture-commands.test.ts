import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import type { Command, CommandPayloads, CommandType } from '../../commands/commands';
import * as schema from '../db/schema';
import { PhotoParentGoneError } from '../domain/commands/photos';
import { dispatchCommand } from '../domain/commands/dispatch';
import { StockItemGoneError } from '../domain/gifts/stock';
import { changeSetDb, commandWith } from '../domain/testing/change-set-db';
import { createServices } from '../services/app-services';

// A stock item's picture sent as commands (docs/dev/02 §2.25.17), through the real handlers and rows.

const A = { userId: 'u1', householdId: 'h1', locale: 'en' as const };
const B = { userId: 'u2', householdId: 'h1', locale: 'en' as const };

let world: ReturnType<typeof changeSetDb>;
let disk: Set<string>;
let sent: number;
beforeEach(() => {
	world = changeSetDb(createServices);
	disk = new Set();
	sent = 0;
	const { store } = world.services.media;
	store.put = async (key) => {
		disk.add(key);
		return key;
	};
	store.delete = async (key) => void disk.delete(key);
});

async function send<T extends CommandType>(type: T, payload: CommandPayloads[T], by = A) {
	const id = `01K6A5ZQ3V9W8X7Y6Z5A4B3C${String(++sent).padStart(2, '0')}`;
	const command = { ...commandWith(type, payload), id } as Command;
	const outcome = await dispatchCommand(world.commandDeps, by, command);
	return { id, outcome };
}

async function applied<T extends CommandType>(type: T, payload: CommandPayloads[T], by = A) {
	const { id, outcome } = await send(type, payload, by);
	if (outcome.status !== 'applied') throw new Error(`${type} was ${outcome.status}`);
	return { id, result: outcome.result };
}

async function refusal<T extends CommandType>(type: T, payload: CommandPayloads[T], by = A) {
	const { outcome } = await send(type, payload, by);
	if (outcome.status !== 'refused') throw new Error(`${type} was ${outcome.status}`);
	return outcome.error;
}

const content = {
	title: 'Lego',
	note: null,
	url: null,
	value: null,
	count: 1,
	ageFrom: null,
	ageTo: null,
	boughtOn: null,
	boughtAt: null,
	storedAt: null,
	ean: '4006381333931',
	description: null,
	visibility: 'shared' as const
};
const add = (over: Partial<CommandPayloads['stock.add']> = {}, by = A) =>
	applied('stock.add', { ...content, ...over }, by);
const itemOf = (answer: { result: unknown }) =>
	(answer.result as { stockItemId: string }).stockItemId;

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
const photo = (parentId: string) => ({
	parentId,
	image: JPEG,
	thumb: JPEG,
	width: 320,
	height: 200
});
const pictures = () => world.db.select().from(schema.photo).all();
const only = () => {
	const [picture, ...more] = pictures();
	expect(more).toEqual([]);
	return picture!;
};

describe('stock.photo', () => {
	it('lands on the item the add made', async () => {
		const added = await add();
		const { result } = await applied('stock.photo', photo(added.id));
		expect(only()).toMatchObject({ id: result, giftStockItemId: itemOf(added), createdBy: 'u1' });
	});

	it('leaves the picture of a box an add counted one more of', async () => {
		const first = await add();
		const { result: kept } = await applied('stock.photo', photo(first.id));
		const again = await add();
		expect(again.result).toEqual({ stockItemId: itemOf(first), raisedBy: 1 });

		const answer = await applied('stock.photo', photo(again.id));

		expect(answer.result).toBe(kept);
		expect(only().id).toBe(kept as string);
		expect(disk.size).toBe(1);
	});

	it('gives a box without a picture the one that came with one more of it', async () => {
		const first = await add();
		const again = await add();
		const { result } = await applied('stock.photo', photo(again.id));
		expect(only()).toMatchObject({ id: result, giftStockItemId: itemOf(first) });
	});

	it('replaces the picture after stock.pictureFor', async () => {
		const added = await add();
		const { result: old } = await applied('stock.photo', photo(added.id));
		const wanted = await applied('stock.pictureFor', { stockItemId: itemOf(added) });
		expect(wanted.result).toEqual({ stockItemId: itemOf(added), raisedBy: null });

		const { result } = await applied('stock.photo', photo(wanted.id));

		expect(result).not.toBe(old);
		expect(only()).toMatchObject({ id: result, giftStockItemId: itemOf(added) });
		expect(disk.size).toBe(1);
	});

	it('refuses a photo behind another member’s, an unapplied or another kind of command', async () => {
		const theirs = await add({}, B);
		const edited = await applied('stock.edit', { ...content, stockItemId: itemOf(theirs) });
		const unnamed = await send('stock.add', { ...content, title: ' ', ean: null });
		expect(unnamed.outcome.status).toBe('refused');

		// An add still being applied: claimed, no result yet.
		const pending = '01K6A5ZQ3V9W8X7Y6Z5A4B3CPP';
		const claim = { id: pending, memberId: 'u1', householdId: 'h1', claimedAt: 1 };
		await world.commandDeps.receipts.claim({ ...claim, type: 'stock.add' });

		for (const parent of [
			theirs.id,
			edited.id,
			unnamed.id,
			pending,
			'01K6A5ZQ3V9W8X7Y6Z5A4B3CZZ'
		]) {
			expect(await refusal('stock.photo', photo(parent))).toBeInstanceOf(PhotoParentGoneError);
		}
		expect(pictures()).toEqual([]);
		expect(disk.size).toBe(0);
	});

	it('refuses a photo for an item removed in between', async () => {
		const added = await add();
		await applied('stock.remove', { stockItemId: itemOf(added) });
		expect(await refusal('stock.photo', photo(added.id))).toBeInstanceOf(StockItemGoneError);
		expect(pictures()).toEqual([]);
		expect(disk.size).toBe(0);
	});

	it('refuses a photo for an item made private in between', async () => {
		const added = await add({}, B);
		const wanted = await applied('stock.pictureFor', { stockItemId: itemOf(added) });
		await applied(
			'stock.edit',
			{ ...content, stockItemId: itemOf(added), visibility: 'private' },
			B
		);
		expect(await refusal('stock.photo', photo(wanted.id))).toBeInstanceOf(StockItemGoneError);
		expect(pictures()).toEqual([]);
	});
});

describe('stock.pictureFor and stock.photoRemove', () => {
	it('answer for an item hidden from the member as for one that is not there', async () => {
		const hidden = itemOf(await add({ visibility: 'private' }, B));
		const added = await applied('stock.pictureFor', { stockItemId: hidden }, B);
		await applied('stock.photo', photo(added.id), B);

		for (const type of ['stock.pictureFor', 'stock.photoRemove'] as const) {
			for (const stockItemId of [hidden, 'nothing']) {
				expect(await refusal(type, { stockItemId })).toBeInstanceOf(StockItemGoneError);
			}
		}
		expect(pictures()).toHaveLength(1);
		expect(disk.size).toBe(1);
	});

	it('removes the picture, and does nothing on an item without one', async () => {
		const added = await add();
		await applied('stock.photo', photo(added.id));
		const stockItemId = itemOf(added);

		for (const _ of [1, 2]) {
			const { result } = await applied('stock.photoRemove', { stockItemId });
			expect(result).toEqual({ stockItemId });
			expect(pictures()).toEqual([]);
			expect(disk.size).toBe(0);
		}
		expect(
			world.db
				.select()
				.from(schema.giftStockItem)
				.where(eq(schema.giftStockItem.id, stockItemId))
				.all()
		).toHaveLength(1);
	});
});
