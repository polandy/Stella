import { unexpectedLog } from '../domain/testing';
import { describe, expect, it } from 'bun:test';
import { giftStockItem } from '../db/schema';
import { createDrizzlePhotoFileReads } from '../db/photo-file-reads';
import { createDrizzleStockRepository } from '../db/stock-repository';
import { addStockItem } from '../domain/gifts/stock';
import { fixedClock } from '../domain/testing/clock';
import { sequentialIds } from '../domain/testing/ids';
import { HIDDEN_STOCK_CODE } from './visibility-parity-stock.fixture';
import { seedParityDb, VIEWERS } from './visibility-parity.fixture';

// Over the parity fixture: an add whose code a hidden item carries raises only an item the member is shown (docs/dev/02 §2.25.17), and leaves every other as it was.

describe('a raise never matches a hidden item', () => {
	it.each([
		['u1', 'shared', 'st-surprise-u2'],
		['u1', 'private', 'st-priv-u1'],
		['u2', 'shared', null],
		['u2', 'private', null],
		['u3', 'shared', 'st-foreign'],
		['u3', 'private', null]
	] as const)('%s adding a %s one raises %p', async (name, visibility, raised) => {
		const db = seedParityDb();
		const counts = () =>
			new Map(
				db
					.select()
					.from(giftStockItem)
					.all()
					.map((item) => [item.id, item.count])
			);
		const before = counts();
		const { id, householdId } = VIEWERS[name]!;
		const answer = await addStockItem(
			{
				log: unexpectedLog,
				stock: createDrizzleStockRepository(db),
				ids: sequentialIds('new'),
				clock: fixedClock(Date.UTC(2050, 0, 1))
			},
			{ userId: id, householdId },
			{ title: 'x', note: null, url: null, count: 1, ean: HIDDEN_STOCK_CODE, visibility }
		);
		expect(answer).toEqual({ stockItemId: raised ?? 'new', raisedBy: raised ? 1 : null });
		expect(counts()).toEqual(
			new Map([...before, raised ? [raised, (before.get(raised) ?? 0) + 1] : ['new', 1]])
		);
	});
});

describe('a stock picture follows its item', () => {
	const SEEN: Record<string, string[]> = {
		u1: [
			'st-mixed',
			'st-on-priv-u1',
			'st-partly-surprise-u2',
			'st-priv-u1',
			'st-shared',
			'st-shared-u2',
			'st-surprise-u2'
		],
		u2: ['st-mixed', 'st-partly-surprise-u2', 'st-shared', 'st-shared-u2'],
		u3: ['st-foreign'],
		u4: ['st-foreign']
	};

	it.each(Object.entries(VIEWERS))(
		'%s gets the file of the items they see',
		async (name, viewer) => {
			const db = seedParityDb();
			const files = createDrizzlePhotoFileReads(db);
			const served: string[] = [];
			for (const { id } of db.select().from(giftStockItem).all())
				if (await files.getVisiblePhotoFile(viewer, `sp-${id}`, 'full')) served.push(id);
			const listed = await createDrizzleStockRepository(db).listVisibleTo(viewer);
			expect(served.toSorted()).toEqual(SEEN[name]!);
			expect(listed.map((read) => read.item.id).toSorted()).toEqual(SEEN[name]!);
			for (const { item, photoId } of listed) expect(photoId).toBe(`sp-${item.id}`);
		}
	);
});
