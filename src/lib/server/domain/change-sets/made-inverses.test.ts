import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import * as schema from '../../db/schema';
import { createServices } from '../../services/app-services';
import { setStockPicture } from '../gifts/stock-picture';
import { changeSetDb, commandWith } from '../testing/change-set-db';
import { applyChangeSet, undoChangeSet, type ChangeSetItem } from './change-sets';

// The additions of slice 14 and the records it rewrites, each applied and taken back (docs/dev/02 §2.28.14).

const actor = { userId: 'u1', householdId: 'h1', locale: 'en' as const };
const { interaction, giftStockItem: stockItem, gift, todo, activityIdea, contact } = schema;
const LONG_AGO = Date.UTC(2026, 9, 3, 12);
const times = { createdAt: LONG_AGO, updatedAt: LONG_AGO + 5 };
const onLea = { contactId: 'lea' };

let world: ReturnType<typeof changeSetDb>;
beforeEach(() => {
	world = changeSetDb(createServices);
	world.db
		.insert(contact)
		.values({ id: 'tom', householdId: 'h1', createdBy: 'u1', displayName: 'Tom' })
		.run();
});

const all = () => ({
	log: world.db.select().from(interaction).all(),
	stock: world.db.select().from(stockItem).all(),
	gift: world.db.select().from(gift).all(),
	todo: world.db.select().from(todo).all(),
	plan: world.db.select().from(activityIdea).all()
});

const attempt = (...items: ChangeSetItem[]) => {
	world.clock.advance(3_600_000);
	return applyChangeSet(world.deps, actor, { id: 'set-1', items });
};
async function apply(...items: ChangeSetItem[]) {
	expect(await attempt(...items)).toEqual({ status: 'applied', changeSetId: 'set-1' });
}
function undo() {
	world.clock.advance(3_600_000);
	return undoChangeSet(world.deps, actor, { id: 'set-1' });
}

const adding = (command: ChangeSetItem['command']) => ({ command, expect: null });

const call = commandWith('interaction.log', {
	...onLea,
	kind: 'call',
	happenedAt: '2026-10-02',
	title: 'Umzug',
	description: null,
	visibility: 'shared',
	participantIds: []
});
const stocked = commandWith('stock.add', {
	title: 'Lego-Set',
	note: null,
	url: null,
	value: null,
	count: 3,
	ageFrom: null,
	ageTo: null,
	boughtOn: null,
	boughtAt: null,
	storedAt: null,
	ean: null,
	description: null,
	visibility: 'shared'
});
const group = commandWith('giftGroup.add', {
	title: 'Zelt',
	note: null,
	url: null,
	occasion: null,
	visibility: 'shared',
	when: null,
	recipients: [{ contactId: 'lea' }, { contactId: 'tom' }]
});
const lego = {
	id: 's1',
	householdId: 'h1',
	createdBy: 'u1',
	title: 'Lego-Set',
	count: 1,
	...times
};
const handOut = commandWith('stock.assign', {
	stockItemId: 's1',
	contactIds: ['lea'],
	occasion: 'now',
	giver: null
});

describe('what a set makes', () => {
	for (const [name, command, of, count] of [
		['a log entry', call, 'log', 1],
		['a present for the stock', stocked, 'stock', 1],
		['the ideas of a group', group, 'gift', 2]
	] as const)
		it(`writes ${name} and takes it away again`, async () => {
			await apply(adding(command));
			expect(all()[of]).toHaveLength(count);
			expect(await undo()).toEqual({ status: 'undone', kept: [] });
			expect(all()[of]).toEqual([]);
		});

	it('hands a piece out and frees it again', async () => {
		world.db.insert(stockItem).values(lego).run();
		await apply({ command: handOut, expect: 'Lego-Set' });
		expect(all().gift.map((one) => [one.contactId, one.stockItemId])).toEqual([['lea', 's1']]);
		expect(await undo()).toEqual({ status: 'undone', kept: [] });
		expect(all().gift).toEqual([]);
	});

	it('refuses a piece of an item with none free as changed', async () => {
		world.db.insert(stockItem).values(lego).run();
		world.db
			.insert(gift)
			.values({
				id: 'g9',
				contactId: 'tom',
				createdBy: 'u1',
				state: 'bought',
				title: 'Lego-Set',
				stockItemId: 's1',
				...times
			})
			.run();
		expect(await attempt({ command: handOut, expect: 'Lego-Set' })).toEqual({
			status: 'stale',
			items: [{ index: 0, current: null }]
		});
	});

	it('keeps a stock item a piece was taken from since', async () => {
		await apply(adding(stocked));
		const [item] = all().stock;
		world.db
			.insert(gift)
			.values({
				id: 'g9',
				contactId: 'tom',
				createdBy: 'u1',
				state: 'bought',
				title: 'Lego-Set',
				stockItemId: item!.id,
				...times
			})
			.run();
		expect(await undo()).toMatchObject({ kept: [{ type: 'stock.add', title: 'Lego-Set' }] });
		expect(all().stock).toHaveLength(1);
	});

	describe('a stock item added on 0.1.36, whose set says nothing of code or description', () => {
		beforeEach(async () => {
			await apply(adding(stocked));
			const { inverse } = world.db.select().from(schema.changeSet).get()!;
			const old = inverse
				.replace(String.raw`\"ean\":null,`, '')
				.replace(String.raw`\"description\":null,`, '');
			expect(old).not.toMatch(/ean\\|description\\/);
			world.db.update(schema.changeSet).set({ inverse: old }).run();
		});

		it('is taken away again', async () => {
			expect(await undo()).toEqual({ status: 'undone', kept: [] });
			expect(all().stock).toEqual([]);
		});

		it('is kept once it was given a code', async () => {
			world.db.update(stockItem).set({ ean: '4002051741938' }).run();
			expect(await undo()).toMatchObject({ kept: [{ type: 'stock.add', title: 'Lego-Set' }] });
			expect(all().stock).toHaveLength(1);
		});
	});

	describe('a stock item with a picture', () => {
		const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0x00]);
		let deleted: string[];
		const pictures = () => world.db.select().from(schema.photo).all();

		beforeEach(async () => {
			deleted = [];
			const { store } = world.services.media;
			store.put = async (key) => key;
			store.delete = async (file) => {
				// Gone only once the undo stands, or a rolled-back one would keep a row without its file.
				expect(pictures()).toEqual([]);
				deleted.push(file);
			};
			await apply(adding(stocked));
			await setStockPicture(world.services.gifts.stockDeps, actor, {
				stockItemId: all().stock[0]!.id,
				upload: { image: JPEG, thumb: JPEG, width: 4, height: 3 },
				onlyIfNone: false
			});
		});

		it('is taken back with its picture, row and file', async () => {
			const [picture] = pictures();
			expect(await undo()).toEqual({ status: 'undone', kept: [] });
			expect(all().stock).toEqual([]);
			expect(pictures()).toEqual([]);
			expect(deleted).toEqual([picture!.filePath]);
		});

		it('is undone, and the failure logged, when the file cannot be deleted', async () => {
			const cause = new Error('read-only');
			world.services.media.store.delete = () => Promise.reject(cause);
			const causes: unknown[] = [];
			world.deps.log.error = (_msg, _fields, error) => void causes.push(error);
			expect(await undo()).toEqual({ status: 'undone', kept: [] });
			expect(causes).toEqual([cause]);
			expect([all().stock, pictures()]).toEqual([[], []]);
			expect(world.db.select().from(schema.changeSet).get()?.undoneAt).toBe(world.clock.now());
		});

		it('keeps row and file when the undo fails after it', async () => {
			const before = [all().stock, pictures()];
			world.deps.changeSets.markUndone = () => Promise.reject(new Error('locked'));
			await expect(undo()).rejects.toThrow('locked');
			expect([all().stock, pictures()]).toEqual(before);
			expect(deleted).toEqual([]);
		});
	});

	describe('a code the stock already carries', () => {
		const CODE = '4002051741938';
		const coded = (count: number) =>
			commandWith('stock.add', { ...stocked.payload, ean: CODE, count });
		const pieceOf = (id: string, contactId: string) =>
			world.db
				.insert(gift)
				.values({
					id,
					contactId,
					createdBy: 'u1',
					state: 'bought',
					title: 'Lego-Set',
					stockItemId: 's1',
					...times
				})
				.run();

		it('is raised, and lowered again on undo, the item staying', async () => {
			world.db
				.insert(stockItem)
				.values({ ...lego, ean: CODE })
				.run();
			const before = all().stock;
			await apply({ command: coded(2), expect: '1' });
			expect(all().stock.map((item) => [item.id, item.count])).toEqual([['s1', 3]]);
			expect(await undo()).toEqual({ status: 'undone', kept: [] });
			expect(all().stock).toEqual([{ ...before[0]!, updatedAt: world.clock.now() }]);
		});

		it('stays raised once the raised piece was handed out', async () => {
			world.db
				.insert(stockItem)
				.values({ ...lego, ean: CODE })
				.run();
			await apply({ command: coded(1), expect: '1' });
			pieceOf('g8', 'lea');
			pieceOf('g9', 'tom');
			expect(await undo()).toMatchObject({ kept: [{ type: 'stock.add', title: 'Lego-Set' }] });
			expect(all().stock.map((item) => item.count)).toEqual([2]);
		});

		it('is refused as changed when the count moved since the preview', async () => {
			world.db
				.insert(stockItem)
				.values({ ...lego, ean: CODE, count: 4 })
				.run();
			expect(await attempt({ command: coded(1), expect: '1' })).toEqual({
				status: 'stale',
				items: [{ index: 0, current: '4' }]
			});
		});

		it('added twice in one set is one item, and undo takes it away whole', async () => {
			await apply(adding(coded(1)), adding(coded(2)));
			expect(all().stock.map((item) => item.count)).toEqual([3]);
			expect(await undo()).toEqual({ status: 'undone', kept: [] });
			expect(all().stock).toEqual([]);
		});

		it('keeps an item it made that was raised since', async () => {
			await apply(adding(coded(1)));
			await world.deps.handlers['stock.add']({ ...actor, userId: 'u2' }, coded(1).payload);
			expect(await undo()).toMatchObject({ kept: [{ type: 'stock.add' }] });
			expect(all().stock.map((item) => item.count)).toEqual([2]);
		});
	});

	it('keeps every idea of a group once one was changed', async () => {
		await apply(adding(group));
		world.db.update(gift).set({ title: 'Zelt für zwei' }).run();
		expect(await undo()).toMatchObject({ kept: [{ type: 'giftGroup.add' }] });
		expect(all().gift).toHaveLength(2);
	});
});

describe('taking back a surprise for several (§2.25.11)', () => {
	const surprise = commandWith('giftGroup.add', {
		title: 'Zelt',
		note: null,
		url: null,
		occasion: null,
		visibility: 'shared',
		hiddenFromRecipients: true,
		when: null,
		recipients: [{ contactId: 'lea' }, { contactId: 'tom' }]
	});

	beforeEach(async () => {
		// Lea, first of the recipients, is another member's own person.
		world.db
			.update(schema.user)
			.set({ selfContactId: 'lea' })
			.where(eq(schema.user.id, 'u2'))
			.run();
		await apply(adding(surprise));
	});

	it('takes all its ideas away at once, the member’s first', async () => {
		expect(await undo()).toEqual({ status: 'undone', kept: [] });
		expect(all().gift).toEqual([]);
	});

	it('keeps them where a hidden idea added since would be given away', async () => {
		const [first] = all().gift;
		world.db
			.insert(gift)
			.values({ ...first!, id: 'g9', contactId: 'tom' })
			.run();
		expect(await undo()).toMatchObject({ kept: [{ type: 'giftGroup.add' }] });
		expect(all().gift).toHaveLength(3);
	});
});

const idea = {
	id: 'g1',
	...onLea,
	createdBy: 'u1',
	state: 'idea' as const,
	title: 'Teleskop',
	...times
};
const task = { id: 't1', ...onLea, createdBy: 'u1', title: 'Rezept senden', ...times };
const outing = { id: 'p1', ...onLea, createdBy: 'u1', title: 'Zoo', ...times };

const gives = commandWith('gift.assign', {
	...onLea,
	giftId: 'g1',
	giver: { contactId: 'tom' },
	coGivers: [],
	when: null
});
const reworded = commandWith('gift.edit', {
	...onLea,
	giftId: 'g1',
	title: 'Fernrohr',
	note: null,
	url: null,
	givenOn: null,
	occasion: null,
	visibility: 'shared',
	value: null,
	when: null
});
const moved = commandWith('todo.edit', {
	...onLea,
	todoId: 't1',
	title: 'Rezept senden',
	dueOn: '2027-01-05',
	visibility: 'shared'
});
const redated = commandWith('plan.edit', {
	...onLea,
	planId: 'p1',
	title: 'Zoo',
	note: null,
	url: null,
	visibility: 'shared',
	when: { kind: 'on_date', on: '2027-05-01' }
});
const booked = commandWith('plan.book', { ...onLea, planId: 'p1' });

describe('what a set rewrites', () => {
	beforeEach(() => {
		world.db.insert(gift).values(idea).run();
		world.db.insert(todo).values(task).run();
		world.db.insert(activityIdea).values(outing).run();
	});

	for (const [name, items] of [
		['a giver put on an idea', [{ command: gives, expect: 'Teleskop' }]],
		['a gift reworded', [{ command: reworded, expect: 'Teleskop' }]],
		['a to-do moved', [{ command: moved, expect: 'Rezept senden' }]],
		[
			'an outing moved and booked',
			[
				{ command: redated, expect: 'Zoo' },
				{ command: booked, expect: 'Zoo' }
			]
		]
	] as const)
		it(`writes ${name} and puts it back`, async () => {
			const before = all();
			await apply(...items);
			expect(all()).not.toEqual(before);
			expect(await undo()).toEqual({ status: 'undone', kept: [] });
			expect(all()).toEqual(before);
		});
});
