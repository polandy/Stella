import { beforeEach, describe, expect, it } from 'bun:test';
import * as schema from '#lib/server/db/schema/index.js';
import type { ProductHit, ProductSource } from '#lib/server/domain/gifts/product-lookup.js';
import type { StockCodeDeps } from '#lib/server/domain/gifts/stock-code.js';
import { setStockPicture } from '#lib/server/domain/gifts/stock-picture.js';
import { addStockItem, type StockContent } from '#lib/server/domain/gifts/stock.js';
import { changeSetDb } from '#lib/server/domain/testing/change-set-db.js';
import { createServices } from '#lib/server/services/app-services.js';
import { MEMBER, routeEvent } from '#lib/server/testing/index.js';
import type { RequestEvent } from './$types';
import { GET } from './+server';

// The stock form's lookup (docs/dev/02 §2.25.17): the household's stock first, then the sources.

const CODE = '4002051741938';
const A = { userId: 'u1', householdId: 'h1' };
const B = { userId: 'u2', householdId: 'h1' };
const USER = { ...MEMBER, id: 'u1', householdId: 'h1' };
const PICTURE = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]);

const HIT: ProductHit = {
	title: 'Abgestaubt!',
	brand: 'Kosmos',
	source: 'dnb',
	pictures: ['https://covers.example.test/a.jpg'],
	description: 'A quick card game.'
};

const game: StockContent = {
	title: 'Abgestaubt!',
	note: null,
	url: null,
	count: 1,
	ean: CODE,
	visibility: 'shared'
};

let world: ReturnType<typeof changeSetDb>;
let asked: string[];
let fetched: (readonly string[])[];

beforeEach(() => {
	world = changeSetDb(createServices);
	// Lea is member u1's own person, so a piece for her can be a surprise for u1.
	world.db.update(schema.user).set({ selfContactId: 'lea' }).run();
	asked = [];
	fetched = [];
});

const source =
	(hit: ProductHit | null): ProductSource =>
	async (code) => {
		asked.push(code);
		return hit;
	};
const down: ProductSource = async () => {
	throw new Error('dnb answered 429');
};
const picture = async (addresses: readonly string[]) => {
	fetched.push(addresses);
	return PICTURE;
};

const stockDeps = () => world.services.gifts.stockDeps;

async function get(
	query: string,
	over: Partial<StockCodeDeps> = {},
	user: typeof USER | null = USER
) {
	const stockCodeDeps: StockCodeDeps = {
		stock: stockDeps().stock,
		productSources: [source(HIT)],
		productPicture: picture,
		...over
	};
	const event = routeEvent<RequestEvent>({
		services: { gifts: { stockCodeDeps } },
		url: `/api/stock/lookup?${query}`,
		user
	});
	const response = await GET(event);
	return { status: response.status, body: await response.json(), headers: response.headers };
}

const add = (over: Partial<StockContent> = {}, by = A) =>
	addStockItem(stockDeps(), by, { ...game, ...over });

const found = {
	status: 'found',
	title: 'Abgestaubt! (Kosmos)',
	source: 'dnb',
	picture: `data:image/jpeg;base64,${Buffer.from(PICTURE).toString('base64')}`,
	description: 'A quick card game.'
};

describe('GET /api/stock/lookup', () => {
	it('answers 401 without a session, asking nothing', async () => {
		const answer = await get(`code=${CODE}`, {}, null);
		expect(answer.status).toBe(401);
		expect(answer.body).toEqual({ error: { code: 'unauthorized' } });
		expect(asked).toEqual([]);
	});

	it.each(['', 'code=', 'code=%20%20', 'code=abc', 'code=4002051741939', 'code=123'])(
		'answers 400 badCode to %j',
		async (query) => {
			const answer = await get(query);
			expect(answer.status).toBe(400);
			expect(answer.body).toEqual({ status: 'badCode' });
			expect(asked).toEqual([]);
		}
	);

	it('answers found with title, source, picture and description, not to be kept', async () => {
		const answer = await get(`code=${CODE}`);
		expect(answer.status).toBe(200);
		expect(answer.body).toEqual(found);
		expect(fetched).toEqual([HIT.pictures]);
		expect(answer.headers.get('cache-control')).toBe('no-store');
	});

	it('hands the source the code normalised', async () => {
		await get('code=746775036744');
		await get('code=4%20002051-741938');
		expect(asked).toEqual(['0746775036744', CODE]);
	});

	it('answers found with no picture when none loads, or there is no fetcher', async () => {
		for (const productPicture of [async () => null, null])
			expect((await get(`code=${CODE}`, { productPicture })).body).toEqual({
				...found,
				picture: null
			});
	});

	it('answers description null when the source had none', async () => {
		const answer = await get(`code=${CODE}`, {
			productSources: [source({ ...HIT, description: null })]
		});
		expect(answer.body.description).toBeNull();
		expect(answer.body).toHaveProperty('description');
	});

	it('answers unknown when no source has it, unavailable when one could not be reached', async () => {
		expect((await get(`code=${CODE}`, { productSources: [source(null)] })).body).toEqual({
			status: 'unknown'
		});
		expect((await get(`code=${CODE}`, { productSources: [down, source(null)] })).body).toEqual({
			status: 'unavailable'
		});
		expect(fetched).toEqual([]);
	});

	it('answers off when looking up is switched off and the stock has no match', async () => {
		const answer = await get(`code=${CODE}`, { productSources: null, productPicture: null });
		expect(answer.body).toEqual({ status: 'off' });
	});

	it('answers inStock from the household, asking no source and loading no picture', async () => {
		const { stockItemId } = await add({ count: 2, storedAt: 'Attic', description: 'Ours' });
		const photoId = await setStockPicture(
			{ ...stockDeps(), media: { put: async (key) => key, delete: async () => {} } },
			A,
			{
				stockItemId,
				upload: { image: PICTURE, width: 2, height: 2, thumb: PICTURE },
				onlyIfNone: false
			}
		);
		const item = {
			id: stockItemId,
			title: 'Abgestaubt!',
			count: 2,
			free: 2,
			storedAt: 'Attic',
			photoId
		};
		for (const productSources of [[source(HIT)], null])
			expect((await get('code=4%20002051%20741938', { productSources })).body).toEqual({
				status: 'inStock',
				item
			});
		expect(asked).toEqual([]);
		expect(fetched).toEqual([]);
	});

	it('counts an item as the member is shown it, without the surprise kept from them', async () => {
		const { stockItemId } = await add({ count: 3 }, B);
		const gift = { contactId: 'lea', createdBy: 'u2', state: 'bought' as const, title: 'piece' };
		world.db
			.insert(schema.gift)
			.values([
				{ ...gift, id: 'surprise', hiddenFromRecipient: 1, stockItemId },
				{ ...gift, id: 'open', hiddenFromRecipient: 0, stockItemId }
			])
			.run();
		const answer = await get(`code=${CODE}`);
		expect(answer.body.item).toMatchObject({ count: 2, free: 1 });
	});

	it('answers as if an item hidden from the member did not exist', async () => {
		await add({ visibility: 'private' }, B);
		for (const query of [`code=${CODE}`, `code=${CODE}&private=1`])
			expect((await get(query)).body).toEqual(found);
		expect((await get(`code=${CODE}`, { productSources: [source(null)] })).body).toEqual({
			status: 'unknown'
		});
	});

	it('matches only an item of the asked visibility', async () => {
		const shared = await add();
		expect((await get(`code=${CODE}&private=1`)).body.status).toBe('found');
		const own = await add({ visibility: 'private' });
		expect((await get(`code=${CODE}&private=1`)).body.item.id).toBe(own.stockItemId);
		expect((await get(`code=${CODE}`)).body.item.id).toBe(shared.stockItemId);
	});
});
