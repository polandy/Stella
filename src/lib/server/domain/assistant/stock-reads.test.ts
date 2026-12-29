import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import * as schema from '../../db/schema';
import { createServices } from '../../services/app-services';
import { testConfig } from '../../testing/test-config';
import { testDb } from '../../testing/test-db';
import { fixedClock } from '../testing/clock';
import { sequentialIds } from '../testing/ids';

// `list_stock` and `suggest_stock` over the real reads: what a member may not learn from them.

const TODAY = '2026-12-20';
const [u1, u2] = [
	{ id: 'u1', householdId: 'h1' },
	{ id: 'u2', householdId: 'h1' }
];

let read: (viewer: typeof u1, name: string, args?: object) => Promise<unknown>;
let addBlocks: () => void;
let describeKite: (words: { ean: string; description: string }) => void;
let leaIsBorn: (profile: Partial<typeof schema.contact.$inferInsert>, other?: string) => void;

beforeEach(() => {
	const { db, sqlite } = testDb();
	db.insert(schema.household).values({ id: 'h1', name: 'H' }).run();
	db.insert(schema.user)
		.values([u1, u2].map(({ id }) => ({ id, householdId: 'h1', email: `${id}@x.test`, name: id })))
		.run();
	const person = (id: string, displayName: string) => ({
		id,
		householdId: 'h1',
		createdBy: 'u1',
		displayName
	});
	db.insert(schema.contact)
		.values([person('own1', 'Anna'), person('own2', 'Ben'), person('lea', 'Lea')])
		.run();
	for (const [member, own] of [
		['u1', 'own1'],
		['u2', 'own2']
	] as const) {
		db.update(schema.user).set({ selfContactId: own }).where(eq(schema.user.id, member)).run();
	}
	const item = (id: string, title: string, count: number) => ({
		id,
		householdId: 'h1',
		createdBy: 'u1',
		title,
		count
	});
	db.insert(schema.giftStockItem)
		.values([item('kite', 'Kite', 2), item('tent', 'Tent', 1)])
		.run();
	// A surprise: the only tent is already meant for u2's own person.
	db.insert(schema.gift)
		.values({
			id: 'g1',
			contactId: 'own2',
			createdBy: 'u1',
			hiddenFromRecipient: 1,
			stockItemId: 'tent',
			state: 'bought',
			title: 'Tent'
		})
		.run();
	const note = (id: string, body: string, visibility: 'shared' | 'private') => ({
		id,
		contactId: 'lea',
		createdBy: 'u1',
		body,
		visibility
	});
	db.insert(schema.note)
		.values([note('n1', 'Likes the wind', 'shared'), note('n2', 'Secret wish', 'private')])
		.run();
	describeKite = (words) =>
		void db
			.update(schema.giftStockItem)
			.set({ ...words, createdAt: Date.UTC(2026, 10, 3, 12) })
			.where(eq(schema.giftStockItem.id, 'kite'))
			.run();
	addBlocks = () =>
		void db
			.insert(schema.giftStockItem)
			.values({ ...item('blocks', 'Blocks', 1), ageFrom: 5, ageTo: 9 })
			.run();
	leaIsBorn = (profile, other) => {
		db.update(schema.contact)
			.set({ birthDate: null, birthDatePrecision: 'full', birthYearEstimate: null, ...profile })
			.where(eq(schema.contact.id, 'lea'))
			.run();
		// An *Other birthday* the move kept: a muted custom date that must never count (ADR-152).
		if (other !== undefined)
			db.insert(schema.importantDate)
				.values({
					id: 'd-lea',
					contactId: 'lea',
					kind: 'custom',
					label: 'Other birthday',
					date: other,
					remind: 0
				})
				.run();
	};
	const services = createServices({
		config: testConfig(),
		db,
		sqlite,
		clock: fixedClock(Date.UTC(2026, 11, 20, 9)),
		ids: sequentialIds(),
		version: '1.0.0'
	});
	const { tools } = services.mcp;
	read = (viewer, name, args = {}) => tools.read(viewer, { name, arguments: args }, TODAY);
});

const titles = (result: unknown) =>
	(result as { items: { title: string }[] }).items.map((one) => one.title).sort();

describe('list_stock', () => {
	it('leaves a surprise piece out for the member it is kept from, and only for them', async () => {
		expect(titles(await read(u1, 'list_stock'))).toEqual(['Kite', 'Tent']);
		expect(titles(await read(u2, 'list_stock'))).toEqual(['Kite']);
	});

	it('lists only what has a free piece when asked', async () => {
		expect(titles(await read(u1, 'list_stock', { free: true }))).toEqual(['Kite']);
	});
});

describe('the code, the capture day and the description', () => {
	const long = 'x'.repeat(600);
	beforeEach(() => describeKite({ ean: '4002051741938', description: long }));

	type Seen = { title: string; ean: string; description: string; addedOn: string };
	const listed = async (args: object = {}) =>
		((await read(u1, 'list_stock', args)) as { items: Seen[] }).items;
	const kite = async (args?: object) => (await listed(args)).find((one) => one.title === 'Kite');

	it('lists them, the description cut to 200 characters', async () => {
		expect(await kite()).toMatchObject({
			ean: '4002051741938',
			addedOn: '2026-11-03',
			description: `${'x'.repeat(199)}…`
		});
	});

	it('lists the whole description with full', async () => {
		expect((await kite({ full: true }))?.description).toBe(long);
	});

	it('says null where there is none', async () => {
		const tent = (await listed()).find((one) => one.title === 'Tent');
		expect(tent).toMatchObject({ ean: null, description: null });
	});

	it('gives suggest_stock’s one item whole and the listed ones cut', async () => {
		const one = await read(u1, 'suggest_stock', { stockId: 'kite' });
		expect((one as { item: Seen }).item.description).toBe(long);
		const many = await read(u1, 'suggest_stock', { personId: 'lea' });
		const found = (many as { items: Seen[] }).items.find((item) => item.title === 'Kite');
		expect(found?.description).toHaveLength(200);
	});
});

describe('suggest_stock', () => {
	beforeEach(() => addBlocks());

	const candidates = async (viewer: typeof u1) => {
		const result = await read(viewer, 'suggest_stock', { stockId: 'kite' });
		return (result as { candidates: { personId: string; notes: string[] }[] }).candidates;
	};

	it('weighs an item’s ages by the estimate beside a day without a year', async () => {
		const forBlocks = async () => {
			const result = await read(u1, 'suggest_stock', { stockId: 'blocks' });
			return (result as { candidates: { personId: string }[] }).candidates.map((c) => c.personId);
		};
		leaIsBorn({ birthDate: '--01-05', birthDatePrecision: 'month_day', birthYearEstimate: '2019' });
		expect(await forBlocks()).toContain('lea');
		leaIsBorn({ birthDate: '--01-05', birthDatePrecision: 'month_day', birthYearEstimate: '2024' });
		expect(await forBlocks()).not.toContain('lea');
	});

	it('names nobody who has died, and still the living', async () => {
		expect((await candidates(u1)).map((one) => one.personId)).toContain('lea');
		leaIsBorn({ isDeceased: 1 });
		expect((await candidates(u1)).map((one) => one.personId)).not.toContain('lea');
	});

	it('never names the asking member’s own person', async () => {
		const ids = (await candidates(u1)).map((one) => one.personId);
		expect(ids).toContain('lea');
		expect(ids).not.toContain('own1');
		expect(await read(u1, 'suggest_stock', { personId: 'own1' })).toEqual({
			error: 'No stock item or person the member may match has that id.'
		});
	});

	it('sends shared notes and not the member’s private ones', async () => {
		const lea = (await candidates(u1)).find((one) => one.personId === 'lea');
		expect(lea?.notes).toEqual(['Likes the wind']);
	});

	const whole = { birthDate: '2019-01-05', birthDatePrecision: 'full' } as const;
	const day = { birthDate: '--01-05', birthDatePrecision: 'month_day' } as const;

	it.each([
		['a whole day, never an Other birthday beside it', whole, '2010-01-01', 7, '2027-01-05'],
		[
			'an estimate beside a day without a year, the day still the occasion',
			{ ...day, birthYearEstimate: '2019' },
			undefined,
			'about 7',
			'2027-01-05'
		],
		['a day without a year alone', day, undefined, null, '2027-01-05'],
		['an estimate alone', { birthYearEstimate: '2019' }, undefined, 'about 7', null],
		['nobody’s birthday, an Other birthday alone being none', {}, '2019-01-05', null, null]
	] as const)('reads %s', async (_, profile, other, age, birthday) => {
		leaIsBorn(profile, other);
		const asked = { personId: 'lea', occasion: 'birthday' };
		expect(await read(u1, 'suggest_stock', asked)).toMatchObject({
			person: { age, next: birthday === null ? null : { on: birthday } }
		});
	});

	it('offers an item by the age the profile gives', async () => {
		leaIsBorn(whole, '1980-01-01');
		const result = await read(u1, 'suggest_stock', { personId: 'lea' });
		expect(titles(result)).toEqual(['Blocks', 'Kite']);
		const { candidates: fits } = (await read(u1, 'suggest_stock', { stockId: 'blocks' })) as {
			candidates: { personId: string }[];
		};
		// Ben's age is unknown, which rules nothing out.
		expect(fits.map((one) => one.personId).sort()).toEqual(['lea', 'own2']);
	});

	it('refuses both an item and a person at once', async () => {
		const result = await read(u1, 'suggest_stock', { stockId: 'kite', personId: 'lea' });
		expect(result).toHaveProperty('error');
	});
});
