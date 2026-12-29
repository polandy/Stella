import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { inEnglish } from '../../../i18n/phrase';
import * as schema from '../../db/schema';
import { createServices } from '../../services/app-services';
import { changeSetDb } from '../testing/change-set-db';
import { InvalidGiftError } from './gifts';
import {
	addStockItem,
	editStockItem,
	listStock,
	removeStockItem,
	StockItemGoneError
} from './stock';
import { removeStockPicture, setStockPicture } from './stock-picture';

// One small picture per stock item (docs/dev/02 §2.25.17), over the real rows and a media store in memory.

const A = { userId: 'u1', householdId: 'h1' };
const B = { userId: 'u2', householdId: 'h1' };
const FOREIGN = { userId: 'x', householdId: 'h2' };
const { photo, gift, giftStockItem } = schema;

let world: ReturnType<typeof changeSetDb>;
let disk: Map<string, Uint8Array>;
let logged: unknown[];
beforeEach(() => {
	logged = [];
	world = changeSetDb(createServices, {
		error: (_msg, _fields, cause) => void logged.push(cause),
		warn: () => {},
		info: () => {}
	});
	disk = new Map();
	const { store } = world.services.media;
	store.put = async (key, bytes) => {
		disk.set(key, bytes);
		return key;
	};
	store.delete = async (key) => void disk.delete(key);
	// Lea is member A's own person, so a piece for her can be a surprise for A.
	world.db.update(schema.user).set({ selfContactId: 'lea' }).where(eq(schema.user.id, 'u1')).run();
});

const deps = () => world.services.gifts.stockDeps;
const rows = () => world.db.select().from(photo).all();
const files = () => [...disk.keys()].toSorted();

const JPEG = [0xff, 0xd8, 0xff];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const WEBP = [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50];
const picture = (size = 10, start = JPEG) => {
	const image = new Uint8Array(size);
	image.set(start);
	return { image, thumb: new Uint8Array(), width: 320, height: 200 };
};

const lego = { title: 'Lego', note: null, url: null, count: 1, visibility: 'shared' as const };
const stocked = async (visibility: 'shared' | 'private' = 'shared', by = A) =>
	(await addStockItem(deps(), by, { ...lego, visibility })).stockItemId;
const set = (stockItemId: string, upload = picture(), by = A, onlyIfNone = false) =>
	setStockPicture(deps(), by, { stockItemId, upload, onlyIfNone });
const fileFor = (by: typeof A, id: string, variant: 'full' | 'view' | 'thumb' = 'full') =>
	world.services.media.photoFiles.getVisiblePhotoFile(
		{ id: by.userId, householdId: by.householdId },
		id,
		variant
	);
const shownTo = async (by: typeof A) =>
	(await listStock(deps(), { id: by.userId, householdId: by.householdId })).map((e) => e.photoId);

async function refused(run: Promise<unknown>) {
	const error = await run.then(
		() => null,
		(err: unknown) => err
	);
	if (!(error instanceof InvalidGiftError)) throw new Error(`not refused: ${String(error)}`);
	expect(inEnglish(error.phrase)).toBe('This picture cannot be used. Try another one.');
	expect(rows()).toEqual([]);
	expect(files()).toEqual([]);
}

describe('setStockPicture', () => {
	it('stores one row and one file, seen with the item', async () => {
		const item = await stocked('private');
		const upload = picture();
		const id = await set(item, { ...upload, thumb: new Uint8Array([1, 2, 3]) });
		expect(rows()).toMatchObject([
			{
				id,
				householdId: 'h1',
				giftStockItemId: item,
				contactId: null,
				journalEntryId: null,
				circleId: null,
				createdBy: 'u1',
				visibility: 'private',
				filePath: `${id}.jpg`,
				thumbPath: `${id}.jpg`,
				viewPath: null,
				mime: 'image/jpeg',
				width: 320,
				height: 200,
				sizeBytes: 10,
				takenAt: null,
				createdAt: world.clock.now()
			}
		]);
		expect([...disk]).toEqual([[`${id}.jpg`, upload.image]]);
		expect(await shownTo(A)).toEqual([id]);
	});

	it.each([
		['a PNG', PNG, 'image/png', 'png'],
		['a WebP', WEBP, 'image/webp', 'webp']
	])('takes %s, named by its bytes', async (_name, start, mime, ext) => {
		const id = await set(await stocked(), picture(20, start));
		expect(rows()).toMatchObject([{ mime, filePath: `${id}.${ext}` }]);
	});

	it('replaces the one there, its row and its file', async () => {
		const item = await stocked();
		const other = await stocked();
		const beside = await set(other);
		const old = await set(item);
		const next = await set(item, picture(12), B);
		expect(next).not.toBe(old);
		expect(
			rows()
				.map((row) => row.id)
				.toSorted()
		).toEqual([beside, next].toSorted());
		expect(files()).toEqual([`${beside}.jpg`, `${next}.jpg`].toSorted());
	});

	it('keeps the one there with onlyIfNone, and answers its id', async () => {
		const item = await stocked();
		const old = await set(item);
		const before = rows();
		expect(await set(item, picture(12), B, true)).toBe(old);
		expect(rows()).toEqual(before);
		expect(disk.get(`${old}.jpg`)).toHaveLength(10);
		expect(files()).toHaveLength(1);
	});

	it('stores with onlyIfNone where there is none', async () => {
		const id = await set(await stocked(), picture(), A, true);
		expect(rows().map((row) => row.id)).toEqual([id]);
	});

	it('keeps with onlyIfNone one stored while the file was written', async () => {
		const item = await stocked();
		const { store } = world.services.media;
		const put = store.put;
		let first = '';
		store.put = async (key, bytes) => {
			store.put = put;
			first = await set(item, picture(12), B);
			return put(key, bytes);
		};
		expect(await set(item, picture(), A, true)).toBe(first);
		expect(rows().map((row) => row.id)).toEqual([first]);
		expect(files()).toEqual([`${first}.jpg`]);
	});

	it('takes the bounds themselves: 100000 bytes, 1 and 320 pixels', async () => {
		const item = await stocked();
		await set(item, { ...picture(100_000), width: 1, height: 320 });
		expect(rows()).toMatchObject([{ sizeBytes: 100_000, width: 1, height: 320 }]);
	});

	it.each([
		['100001 bytes', picture(100_001)],
		['no bytes', { ...picture(), image: new Uint8Array() }],
		['HTML', { ...picture(), image: new TextEncoder().encode('<html><body>no</body></html>') }],
		['a GIF', { ...picture(), image: new TextEncoder().encode('GIF89a..........') }],
		['a width of 321', { ...picture(), width: 321 }],
		['a height of 321', { ...picture(), height: 321 }],
		['a width of 0', { ...picture(), width: 0 }],
		['a height of 0', { ...picture(), height: 0 }],
		['a part width', { ...picture(), width: 10.5 }],
		['no number', { ...picture(), height: Number.NaN }]
	])('refuses %s and stores nothing', async (_name, upload) => {
		await refused(set(await stocked(), upload));
	});

	it('refuses an item the member does not see, or that is gone, and stores nothing', async () => {
		const mine = await stocked('private');
		for (const [id, by] of [
			[mine, B],
			[mine, FOREIGN],
			['nope', A]
		] as const)
			await expect(set(id, picture(), by)).rejects.toBeInstanceOf(StockItemGoneError);
		expect(rows()).toEqual([]);
		expect(files()).toEqual([]);
	});

	it('leaves no row and no file when the item goes while the file is written', async () => {
		const item = await stocked();
		const { store } = world.services.media;
		const put = store.put;
		store.put = async (key, bytes) => {
			await removeStockItem(deps(), B, { stockItemId: item });
			return put(key, bytes);
		};
		await expect(set(item)).rejects.toBeInstanceOf(StockItemGoneError);
		expect(rows()).toEqual([]);
		expect(files()).toEqual([]);
	});

	it('keeps the old picture when the new file cannot be written', async () => {
		const item = await stocked();
		await set(item);
		const before = rows();
		world.services.media.store.put = () => Promise.reject(new Error('disk full'));
		await expect(set(item)).rejects.toThrow('disk full');
		expect(rows()).toEqual(before);
		expect(files()).toEqual([before[0]!.filePath]);
	});

	it('stands when the old file cannot be deleted, which is said', async () => {
		const item = await stocked();
		const old = await set(item);
		world.services.media.store.delete = () => Promise.reject(new Error('read-only'));
		await set(item);
		expect(logged).toEqual([new Error('read-only')]);
		expect(rows()).toHaveLength(1);
		expect(rows()[0]!.id).not.toBe(old);
		expect(files()).toContain(rows()[0]!.filePath);
	});
});

describe('taking a picture away', () => {
	it('removes the row and the file, and the item stays', async () => {
		const item = await stocked();
		await set(item);
		await removeStockPicture(deps(), B, { stockItemId: item });
		expect(rows()).toEqual([]);
		expect(files()).toEqual([]);
		expect(await shownTo(A)).toEqual([null]);
	});

	it('does nothing where there is none', async () => {
		const item = await stocked();
		const beside = await set(await stocked());
		await removeStockPicture(deps(), A, { stockItemId: item });
		expect(rows().map((row) => row.id)).toEqual([beside]);
		expect(files()).toEqual([`${beside}.jpg`]);
	});

	it('refuses an item the member does not see, and keeps its picture', async () => {
		const item = await stocked('private');
		const id = await set(item);
		const attempt = removeStockPicture(deps(), B, { stockItemId: item });
		await expect(attempt).rejects.toBeInstanceOf(StockItemGoneError);
		expect(files()).toEqual([`${id}.jpg`]);
		expect(rows()).toHaveLength(1);
	});

	it('goes with its item, and no other picture does', async () => {
		const item = await stocked();
		await set(item);
		const beside = await set(await stocked());
		await removeStockItem(deps(), A, { stockItemId: item });
		expect(rows().map((row) => row.id)).toEqual([beside]);
		expect(files()).toEqual([`${beside}.jpg`]);
	});

	it.each([
		['the picture', removeStockPicture],
		['the item', removeStockItem]
	])('takes the row of %s first, so a file that stays behind is shown nowhere', async (_n, run) => {
		const item = await stocked();
		const id = await set(item);
		world.services.media.store.delete = () => Promise.reject(new Error('read-only'));
		await run(deps(), A, { stockItemId: item });
		expect(logged).toEqual([new Error('read-only')]);
		expect(rows()).toEqual([]);
		expect(await fileFor(A, id)).toBeNull();
	});
});

describe('who gets the file', () => {
	it('gives both members the picture of a shared item, in every size the one file', async () => {
		const id = await set(await stocked());
		const file = { path: `${id}.jpg`, mime: 'image/jpeg' };
		for (const variant of ['full', 'view', 'thumb'] as const) {
			expect(await fileFor(A, id, variant)).toEqual(file);
			expect(await fileFor(B, id, variant)).toEqual(file);
		}
		expect(await fileFor(FOREIGN, id)).toBeNull();
	});

	it('gives nobody else the picture of a private item', async () => {
		const id = await set(await stocked('private'));
		expect(await fileFor(B, id)).toBeNull();
		expect(await fileFor(A, id)).not.toBeNull();
	});

	it('hides the picture of a box whose every piece is a surprise for the member', async () => {
		const item = await stocked('shared', B);
		// By A's own hand, so that only the item decides.
		const id = await set(item);
		expect(await fileFor(A, id)).not.toBeNull();
		world.db
			.insert(gift)
			.values({
				id: 'g1',
				contactId: 'lea',
				createdBy: 'u2',
				state: 'bought',
				title: 'Lego',
				hiddenFromRecipient: 1,
				stockItemId: item
			})
			.run();
		expect(await fileFor(A, id)).toBeNull();
		expect(await fileFor(B, id)).not.toBeNull();
		expect(await shownTo(A)).toEqual([]);
	});

	it('follows its item when that turns private, and back', async () => {
		const item = await stocked();
		const id = await set(item, picture(), B);
		const beside = await set(await stocked());
		const turn = (visibility: 'shared' | 'private') =>
			editStockItem(deps(), A, { ...lego, stockItemId: item, visibility });
		const seen = () => new Map(rows().map((row) => [row.id, row.visibility]));
		await turn('private');
		expect(seen()).toEqual(
			new Map([
				[id, 'private'],
				[beside, 'shared']
			])
		);
		expect(await fileFor(B, id)).toBeNull();
		await turn('shared');
		expect(seen()).toEqual(
			new Map([
				[id, 'shared'],
				[beside, 'shared']
			])
		);
		expect(await fileFor(B, id)).not.toBeNull();
	});

	it('is gone with an item no row names any more', async () => {
		const item = await stocked();
		const id = await set(item);
		world.db.delete(giftStockItem).where(eq(giftStockItem.id, item)).run();
		expect(await fileFor(A, id)).toBeNull();
	});
});

describe('a stock picture is no gallery photo', () => {
	it('is not in a gallery, nor on *On this day*, and no gallery write reaches it', async () => {
		const id = await set(await stocked());
		// As an older or foreign archive could bring it: with a day of its own.
		world.db.update(photo).set({ takenAt: '2020-12-23T10:00:00' }).where(eq(photo.id, id)).run();
		const viewer = { id: 'u1', householdId: 'h1' };
		const { galleryDeps, memoryDeps } = world.services.media;
		const day = { days: ['12-23'], before: '2026-12-23', limit: 10 };
		const gallery = () => galleryDeps.gallery.listGalleryPhotos(viewer, 'lea');
		expect(await gallery()).toEqual([]);
		expect(await memoryDeps.memories.photosOn(viewer, day)).toEqual([]);

		const own = { householdId: 'h1', authorId: 'u1', photoId: id };
		const before = rows();
		expect(await galleryDeps.photos.updateOwnGalleryPhoto({ ...own, caption: 'x' })).toBe(false);
		await galleryDeps.photos.setGalleryPhotoPin('h1', id, 5);
		expect(rows()).toEqual(before);

		// The control: the same row on a person is in all of them.
		world.db.update(photo).set({ giftStockItemId: null, contactId: 'lea' }).run();
		expect((await gallery()).map((one) => one.id)).toEqual([id]);
		expect((await memoryDeps.memories.photosOn(viewer, day)).map((one) => one.id)).toEqual([id]);
		expect(await galleryDeps.photos.updateOwnGalleryPhoto({ ...own, caption: 'x' })).toBe(true);
	});
});
