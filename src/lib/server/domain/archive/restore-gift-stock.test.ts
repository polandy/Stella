import { describe, expect, it } from 'bun:test';
import type { Clock } from '../../clock';
import type { IdGenerator } from '../../id';
import type { HouseholdSnapshot } from './archive';
import { buildArchiveDocument } from './document';
import { planRestore, type RestoreTarget } from './restore';

// The stock of presents bought ahead through an archive and back (docs/dev/02 §2.15, §2.25.17).

const clock: Clock = { now: () => Date.UTC(2026, 11, 20, 8, 0) };
const CREATED = Date.UTC(2026, 10, 1);

function counter(): IdGenerator {
	let n = 0;
	return { next: () => `new-${++n}` };
}

const target: RestoreTarget = {
	householdId: 'h-here',
	actorId: 'u-admin',
	memberIds: ['u-admin', 'u-1'],
	relationshipTypeIds: [],
	symmetricTypeIds: [],
	tags: [],
	birthdays: new Map(),
	locale: 'en'
};

const stockRow = {
	id: 'st-1',
	household_id: 'h-old',
	created_by: 'u-1',
	visibility: 'shared',
	title: 'Lego fire station',
	note: 'the big box',
	url: 'https://shop.example/lego',
	value: 30,
	count: 3,
	age_from: 6,
	age_to: 9,
	bought_on: '2026-11-02',
	bought_at: 'Toy shop',
	stored_at: 'Attic',
	ean: '4002051741938',
	description: 'Ages 6+\nTwo players',
	created_at: CREATED
};

const giftFrom = (contact_id: string, stock_item_id: string | null) => ({
	id: `g-${contact_id}`,
	contact_id,
	state: 'bought',
	title: 'Lego fire station',
	visibility: 'shared',
	stock_item_id,
	created_by: 'u-1',
	created_at: CREATED
});

const snapshotWith = (
	stock: Record<string, unknown>[],
	gifts: Record<string, unknown>[],
	photos: Record<string, unknown>[] = []
) =>
	({
		householdName: 'Familie Brunner',
		mediaPaths: [],
		tables: {
			contact: ['mia', 'ben'].map((id) => ({ id, display_name: id, created_by: 'u-1' })),
			gift_stock_item: stock,
			gift: gifts,
			photo: photos
		}
	}) satisfies HouseholdSnapshot;

const tableOf = (plan: ReturnType<typeof planRestore>, name: string) =>
	plan.tables.find((t) => t.table === name)?.rows ?? [];

const roundTrip = (snapshot: HouseholdSnapshot) =>
	planRestore(
		{ ids: counter(), clock },
		JSON.parse(JSON.stringify(buildArchiveDocument(snapshot, clock.now()))),
		target
	);

describe('the gift stock in an archive', () => {
	it('is written once, and each gift taken from it names it', () => {
		const document = buildArchiveDocument(
			snapshotWith([stockRow], [giftFrom('mia', 'st-1')]),
			clock.now()
		);
		expect(document.gift_stock).toEqual([
			{
				id: 'st-1',
				title: 'Lego fire station',
				note: 'the big box',
				url: 'https://shop.example/lego',
				value: 30,
				count: 3,
				age_from: 6,
				age_to: 9,
				bought_on: '2026-11-02',
				bought_at: 'Toy shop',
				stored_at: 'Attic',
				ean: '4002051741938',
				description: 'Ages 6+\nTwo players',
				visibility: 'shared',
				author: 'u-1',
				created_at: new Date(CREATED).toISOString()
			}
		]);
		const mia = document.people.find((p) => p.id === 'mia') as { gifts: { stock_item: string }[] };
		expect(mia.gifts[0]?.stock_item).toBe('st-1');
	});

	it('comes back into this household, before the gifts taken from it', () => {
		const plan = roundTrip(snapshotWith([stockRow], [giftFrom('mia', 'st-1')]));
		expect(tableOf(plan, 'gift_stock_item')).toEqual([
			{
				id: 'st-1',
				household_id: 'h-here',
				created_by: 'u-1',
				visibility: 'shared',
				title: 'Lego fire station',
				note: 'the big box',
				url: 'https://shop.example/lego',
				value: 30,
				count: 3,
				age_from: 6,
				age_to: 9,
				bought_on: '2026-11-02',
				bought_at: 'Toy shop',
				stored_at: 'Attic',
				ean: '4002051741938',
				description: 'Ages 6+\nTwo players',
				created_at: CREATED,
				updated_at: CREATED
			}
		]);
		expect(tableOf(plan, 'gift').map((g) => g.stock_item_id)).toEqual(['st-1']);
		const order = plan.tables.map((t) => t.table);
		expect(order.indexOf('gift_stock_item')).toBeLessThan(order.indexOf('gift'));
		expect(plan.warnings).toEqual([]);
	});

	describe('its picture', () => {
		const picture = {
			id: 'p-1',
			household_id: 'h-old',
			contact_id: null,
			gift_stock_item_id: 'st-1',
			created_by: 'u-1',
			visibility: 'private',
			file_path: 'p-1.jpg',
			thumb_path: 'p-1.jpg',
			view_path: null,
			mime: 'image/jpeg',
			width: 320,
			height: 200,
			size_bytes: 25_000,
			created_at: CREATED + 5
		};
		const secret = { ...stockRow, visibility: 'private' };

		it('is written with the item, and comes back on it as one file', () => {
			const snapshot = snapshotWith([secret, { ...stockRow, id: 'st-2' }], [], [picture]);
			const { gift_stock } = buildArchiveDocument(snapshot, clock.now());
			expect(gift_stock.map((item) => item.photo)).toEqual([
				{
					id: 'p-1',
					file: 'p-1.jpg',
					mime: 'image/jpeg',
					width: 320,
					height: 200,
					bytes: 25_000
				},
				undefined
			]);

			const plan = roundTrip(snapshot);
			expect(tableOf(plan, 'photo')).toEqual([
				expect.objectContaining({
					id: 'p-1',
					household_id: 'h-here',
					gift_stock_item_id: 'st-1',
					contact_id: null,
					journal_entry_id: null,
					circle_id: null,
					created_by: 'u-1',
					visibility: 'private',
					file_path: 'p-1.jpg',
					thumb_path: 'p-1.jpg',
					view_path: null,
					mime: 'image/jpeg',
					width: 320,
					height: 200,
					size_bytes: 25_000,
					created_at: CREATED
				})
			]);
			expect(plan.mediaPaths).toEqual(['p-1.jpg']);
			expect(plan.warnings).toEqual([]);
		});

		it('is refused when its path leaves the media folder; the item stays', () => {
			const plan = roundTrip(
				snapshotWith([stockRow], [], [{ ...picture, file_path: '../stella.db' }])
			);
			expect(tableOf(plan, 'photo')).toEqual([]);
			expect(plan.mediaPaths).toEqual([]);
			expect(plan.warnings).toEqual([{ code: 'photoBadPath', file: '../stella.db' }]);
			expect(tableOf(plan, 'gift_stock_item')).toHaveLength(1);
		});

		it('is left out with an item without a name', () => {
			const plan = roundTrip(snapshotWith([{ ...stockRow, title: null }], [], [picture]));
			expect(tableOf(plan, 'photo')).toEqual([]);
			expect(plan.mediaPaths).toEqual([]);
		});
	});

	it('restores an archive from before the stock as it did, with none', () => {
		const document = JSON.parse(
			JSON.stringify(buildArchiveDocument(snapshotWith([], [giftFrom('mia', null)]), clock.now()))
		);
		delete document.gift_stock;
		const plan = planRestore({ ids: counter(), clock }, document, target);
		expect(tableOf(plan, 'gift_stock_item')).toEqual([]);
		expect(tableOf(plan, 'gift').map((g) => g.stock_item_id)).toEqual([null]);
		expect(plan.warnings).toEqual([]);
	});

	it('keeps a gift whose item is not in the archive, taken from nowhere, and says so', () => {
		const plan = roundTrip(snapshotWith([], [giftFrom('mia', 'st-gone')]));
		expect(tableOf(plan, 'gift').map((g) => g.stock_item_id)).toEqual([null]);
		expect(plan.warnings).toEqual([{ code: 'stockItemMissing' }]);
	});

	it('leaves out an item without a name, and says so', () => {
		const plan = roundTrip(snapshotWith([{ ...stockRow, title: null }], []));
		expect(tableOf(plan, 'gift_stock_item')).toEqual([]);
		expect(plan.warnings).toEqual([{ code: 'stockItemIncomplete' }]);
	});

	it('mends what the form could not have written: a count out of range, a bad age, day, link or value', () => {
		const plan = roundTrip(
			snapshotWith(
				[
					{
						...stockRow,
						count: 500,
						age_from: 9,
						age_to: 6,
						bought_on: '2026-02-30',
						url: 'javascript:alert(1)',
						value: -4
					},
					{ ...stockRow, id: 'st-2', count: 0, age_from: 200, age_to: 3 }
				],
				[]
			)
		);
		expect(
			tableOf(plan, 'gift_stock_item').map((s) => [
				s.count,
				s.age_from,
				s.age_to,
				s.bought_on,
				s.url,
				s.value
			])
		).toEqual([
			[99, null, null, null, null, null],
			[1, null, 3, '2026-11-02', 'https://shop.example/lego', 30]
		]);
	});

	it('drops a code that fails the check and cuts a description to 600 characters', () => {
		const plan = roundTrip(
			snapshotWith(
				[{ ...stockRow, ean: '4002051741939', description: 'a'.repeat(600) + 'b'.repeat(100) }],
				[]
			)
		);
		const [restored] = tableOf(plan, 'gift_stock_item');
		expect([restored?.ean, restored?.description]).toEqual([null, 'a'.repeat(600)]);
	});

	it('cleans a description as saving does: line breaks, blanks, no half character at the cut', () => {
		const descriptions = [' a\r\nb ', '   ', 'a'.repeat(599) + '🎲', 'a'.repeat(599) + ' b'];
		const plan = roundTrip(
			snapshotWith(
				descriptions.map((description, i) => ({ ...stockRow, id: `st-${i}`, description })),
				[]
			)
		);
		expect(tableOf(plan, 'gift_stock_item').map((s) => s.description)).toEqual([
			'a\nb',
			null,
			'a'.repeat(599),
			'a'.repeat(599)
		]);
	});

	it('restores an item written before the code and the description without them', () => {
		const { ean: _ean, description: _description, ...older } = stockRow;
		const [restored] = tableOf(roundTrip(snapshotWith([older], [])), 'gift_stock_item');
		expect([restored?.ean, restored?.description, restored?.title]).toEqual([
			null,
			null,
			'Lego fire station'
		]);
	});

	it("keeps an item's capture instant, and dates one without it by the restore", () => {
		const document = JSON.parse(
			JSON.stringify(
				buildArchiveDocument(snapshotWith([stockRow, { ...stockRow, id: 'st-2' }], []), clock.now())
			)
		);
		delete document.gift_stock[1].created_at;
		const plan = planRestore({ ids: counter(), clock }, document, target);
		expect(tableOf(plan, 'gift_stock_item').map((s) => s.created_at)).toEqual([
			CREATED,
			clock.now()
		]);
	});

	it('never counts fewer than the gifts taken from an item', () => {
		const plan = roundTrip(
			snapshotWith([{ ...stockRow, count: 1 }], [giftFrom('mia', 'st-1'), giftFrom('ben', 'st-1')])
		);
		expect(tableOf(plan, 'gift_stock_item')[0]?.count).toBe(2);
	});

	it('keeps a count above the most within 99, gifts taken from it or not', () => {
		const plan = roundTrip(
			snapshotWith(
				[
					{ ...stockRow, count: 120 },
					{ ...stockRow, id: 'st-2', count: 5 }
				],
				Array.from({ length: 101 }, (_, i) => ({ ...giftFrom('mia', 'st-2'), id: `g-many-${i}` }))
			)
		);
		expect(tableOf(plan, 'gift_stock_item').map((s) => s.count)).toEqual([99, 99]);
	});
});
