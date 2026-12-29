import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import * as schema from '../../db/schema';
import { demoPicture } from '../../products/demo';
import { createServices } from '../../services/app-services';
import { changeSetDb } from '../testing/change-set-db';
import type { ProductHit, ProductSource } from './product-lookup';
import { addStockItem, editStockItem, removeStockItem, type StockContent } from './stock';
import { nameStockItems, type NameStockDeps } from './stock-name';
import { setStockPicture } from './stock-picture';

// *Look up names* (docs/dev/02 §2.25.17), over the real rows and a media store in memory.

const A = { userId: 'u1', householdId: 'h1' };
const B = { userId: 'u2', householdId: 'h1' };
const { giftStockItem, photo, gift } = schema;

/** Eight codes whose check digit fits. */
const CODES = Array.from({ length: 8 }, (_, i) => {
	const body = `40000000000${i + 1}`;
	const sum = [...body].reduce((total, digit, at) => total + Number(digit) * (at % 2 ? 3 : 1), 0);
	return `${body}${(10 - (sum % 10)) % 10}`;
});

let world: ReturnType<typeof changeSetDb>;
let asked: string[];
let known: Map<string, Partial<ProductHit>>;
let picture: NameStockDeps['productPicture'];
let logged: unknown[];
let whileAsked: (() => Promise<unknown>) | null;

beforeEach(() => {
	asked = [];
	known = new Map();
	logged = [];
	whileAsked = null;
	picture = demoPicture;
	world = changeSetDb(createServices, {
		error: (_msg, _fields, cause) => void logged.push(cause),
		warn: () => {},
		info: () => {}
	});
	const { store } = world.services.media;
	store.put = async (key) => key;
	store.delete = async () => {};
});

const source: ProductSource = async (code) => {
	asked.push(code);
	await whileAsked?.();
	const hit = known.get(code);
	return hit
		? {
				title: 'Found',
				brand: null,
				source: 'demo',
				pictures: ['demo:box'],
				description: null,
				...hit
			}
		: null;
};
const deps = (): NameStockDeps => ({
	...world.services.gifts.stockDeps,
	productSources: [source],
	productPicture: picture
});

const press = (by = A) => nameStockItems(deps(), by);

/** A nameless item unless told otherwise; each is noted a second after the one before. */
async function add(code: string, over: Partial<StockContent> = {}, by = A): Promise<string> {
	world.clock.advance(1000);
	const content = { title: code, note: null, url: null, count: 1, visibility: 'shared' as const };
	return (await addStockItem(deps(), by, { ...content, ean: code, ...over })).stockItemId;
}
const row = (id: string) =>
	world.db.select().from(giftStockItem).where(eq(giftStockItem.id, id)).get()!;
const pictureOf = (id: string) =>
	world.db.select().from(photo).where(eq(photo.giftStockItemId, id)).all();

describe('nameStockItems', () => {
	it('asks six at most, least recently tried first, so unknown codes do not starve the eighth', async () => {
		const ids: string[] = [];
		for (const code of CODES) ids.push(await add(code));
		known.set(CODES[7]!, { title: 'Eighth' });

		world.clock.advance(1000);
		expect(await press()).toEqual({ named: 0, left: 8 });
		expect(asked).toEqual(CODES.slice(0, 6));

		asked = [];
		world.clock.advance(1000);
		expect(await press()).toEqual({ named: 1, left: 7 });
		expect(asked.slice(0, 2)).toEqual([CODES[6]!, CODES[7]!]);
		expect(asked).toHaveLength(6);
		expect(row(ids[7]!).title).toBe('Eighth');
	});

	it('neither counts nor looks up what another member keeps to themselves', async () => {
		await add(CODES[0]!, { visibility: 'private' }, B);
		await add(CODES[1]!);
		expect(await press()).toEqual({ named: 0, left: 1 });
		expect(asked).toEqual([CODES[1]!]);
	});

	it('looks up no item that has a name, nor one without a code', async () => {
		await add(CODES[0]!, { title: 'Lego' });
		await add(CODES[1]!, { title: CODES[1]!, ean: null });
		expect(await press()).toEqual({ named: 0, left: 0 });
		expect(asked).toEqual([]);
	});

	it('writes the name with the brand and keeps everything else', async () => {
		const id = await add(CODES[0]!, {
			visibility: 'private',
			count: 3,
			storedAt: 'Attic',
			note: 'on sale'
		});
		known.set(CODES[0]!, { title: 'Abgestaubt!', brand: 'Kosmos' });
		const before = row(id);
		world.clock.advance(1000);
		expect(await press()).toEqual({ named: 1, left: 0 });
		expect(row(id)).toEqual({
			...before,
			title: 'Abgestaubt! (Kosmos)',
			updatedAt: world.clock.now()
		});
	});

	it('keeps a piece hidden from the member counted', async () => {
		world.db
			.update(schema.user)
			.set({ selfContactId: 'lea' })
			.where(eq(schema.user.id, 'u1'))
			.run();
		const id = await add(CODES[0]!, { count: 3 });
		world.db
			.insert(gift)
			.values({
				id: 'g1',
				contactId: 'lea',
				createdBy: 'u2',
				visibility: 'shared',
				state: 'bought',
				title: 'Surprise',
				stockItemId: id
			})
			.run();
		known.set(CODES[0]!, {});
		await press();
		expect(row(id)).toMatchObject({ title: 'Found', count: 3 });
	});

	it('names a box with more pieces handed out than it counts', async () => {
		const id = await add(CODES[0]!);
		for (const giftId of ['g1', 'g2'])
			world.db
				.insert(gift)
				.values({
					id: giftId,
					contactId: 'lea',
					createdBy: 'u1',
					visibility: 'shared',
					state: 'bought',
					title: 'Piece',
					stockItemId: id
				})
				.run();
		known.set(CODES[0]!, {});
		expect(await press()).toEqual({ named: 1, left: 0 });
		expect(row(id)).toMatchObject({ title: 'Found', count: 1 });
	});

	it('gives a found item the description only where it has none', async () => {
		const bare = await add(CODES[0]!);
		const written = await add(CODES[1]!, { description: 'My own words' });
		const none = await add(CODES[2]!);
		known.set(CODES[0]!, { description: 'A card game.' });
		known.set(CODES[1]!, { description: 'A card game.' });
		known.set(CODES[2]!, {});
		expect(await press()).toEqual({ named: 3, left: 0 });
		expect(row(bare).description).toBe('A card game.');
		expect(row(written).description).toBe('My own words');
		expect(row(none).description).toBeNull();
	});

	it('gives a found item a picture only where it has none', async () => {
		const bare = await add(CODES[0]!);
		const pictured = await add(CODES[1]!);
		const image = new Uint8Array([0xff, 0xd8, 0xff]);
		const own = await setStockPicture(deps(), A, {
			stockItemId: pictured,
			upload: { image, thumb: new Uint8Array(), width: 10, height: 10 },
			onlyIfNone: false
		});
		known.set(CODES[0]!, {});
		known.set(CODES[1]!, {});
		await press();
		expect(pictureOf(bare)).toMatchObject([{ mime: 'image/jpeg', width: 96, height: 96 }]);
		expect(pictureOf(pictured).map((p) => p.id)).toEqual([own]);
	});

	it.each([
		['yields none', async () => null],
		['yields what is no picture', async () => new Uint8Array([1, 2, 3])]
	])('still names the item when the fetcher %s', async (_case, fetcher) => {
		const id = await add(CODES[0]!);
		known.set(CODES[0]!, {});
		picture = fetcher;
		expect(await press()).toEqual({ named: 1, left: 0 });
		expect(row(id).title).toBe('Found');
		expect(pictureOf(id)).toEqual([]);
	});

	it('still names the item when the picture cannot be kept, and says so in the log', async () => {
		const id = await add(CODES[0]!);
		known.set(CODES[0]!, {});
		const failure = new Error('disk full');
		world.services.media.store.put = async () => {
			throw failure;
		};
		expect(await press()).toEqual({ named: 1, left: 0 });
		expect(row(id).title).toBe('Found');
		expect(logged).toEqual([failure]);
	});

	it('only moves an item on when a source cannot be reached', async () => {
		const id = await add(CODES[0]!);
		whileAsked = async () => {
			throw new Error('429');
		};
		const before = row(id);
		world.clock.advance(1000);
		expect(await press()).toEqual({ named: 0, left: 1 });
		expect(row(id)).toEqual({ ...before, updatedAt: world.clock.now() });
	});

	it('leaves a name the member gave while the source was asked', async () => {
		const id = await add(CODES[0]!);
		known.set(CODES[0]!, {});
		whileAsked = () =>
			editStockItem(deps(), A, {
				stockItemId: id,
				title: 'Typed',
				note: null,
				url: null,
				count: 1,
				ean: CODES[0]!,
				visibility: 'shared'
			});
		expect(await press()).toEqual({ named: 0, left: 0 });
		expect(row(id).title).toBe('Typed');
		expect(pictureOf(id)).toEqual([]);
	});

	it('goes on to the next item when one is removed while the source is asked', async () => {
		const gone = await add(CODES[0]!);
		const kept = await add(CODES[1]!);
		known.set(CODES[0]!, {});
		known.set(CODES[1]!, {});
		whileAsked = async () => {
			whileAsked = null;
			await removeStockItem(deps(), A, { stockItemId: gone });
		};
		expect(await press()).toEqual({ named: 1, left: 0 });
		expect(row(kept).title).toBe('Found');
	});

	it('asks nothing with looking up switched off', async () => {
		const id = await add(CODES[0]!);
		const before = row(id);
		world.clock.advance(1000);
		expect(await nameStockItems({ ...deps(), productSources: null }, A)).toEqual({
			named: 0,
			left: 1
		});
		expect(row(id)).toEqual(before);
	});
});
