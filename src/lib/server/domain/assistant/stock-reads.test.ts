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
	const services = createServices({
		config: testConfig({ assistant: { mode: 'demo' } }),
		db,
		sqlite,
		clock: fixedClock(Date.UTC(2026, 11, 20, 9)),
		ids: sequentialIds(),
		version: '1.0.0'
	});
	const tools = services.assistant!.sortItOutDeps.tools;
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

describe('suggest_stock', () => {
	const candidates = async (viewer: typeof u1) => {
		const result = await read(viewer, 'suggest_stock', { stockId: 'kite' });
		return (result as { candidates: { personId: string; notes: string[] }[] }).candidates;
	};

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

	it('refuses both an item and a person at once', async () => {
		const result = await read(u1, 'suggest_stock', { stockId: 'kite', personId: 'lea' });
		expect(result).toHaveProperty('error');
	});
});
