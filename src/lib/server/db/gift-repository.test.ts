import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { Viewer } from '../access/visibility';
import { createTranslator } from '../../i18n/translate';
import { calendarFeed } from '../domain/dates/calendar-feed';
import { NO_GIVER, type Gift } from '../domain/gifts/gifts';
import { createDrizzleGiftRepository } from './gift-repository';
import * as schema from './schema';
import { testDb } from '../testing/test-db';

const H = 'household-1';
const U1 = 'user-1';
const U2 = 'user-2';
const viewerU1: Viewer = { id: U1, householdId: H };
const viewerU2: Viewer = { id: U2, householdId: H };

let db: BunSQLiteDatabase<typeof schema>;
let repo: ReturnType<typeof createDrizzleGiftRepository>;

function gift(over: Partial<Gift>): Gift {
	return {
		id: 'g',
		...NO_GIVER,
		storedAt: null,
		value: null,
		stockItemId: null,
		contactId: 'c-shared',
		createdBy: U1,
		visibility: 'shared',
		hiddenFromRecipient: false,
		state: 'idea',
		title: 'Teapot',
		note: null,
		url: null,
		givenOn: null,
		occasion: null,
		when: null,
		whenCheckedOn: null,
		groupId: null,
		createdAt: 0,
		updatedAt: 0,
		...over
	};
}

beforeEach(() => {
	const { db: freshDb } = testDb();
	db = freshDb;
	db.insert(schema.household).values({ id: H, name: 'H' }).run();
	db.insert(schema.user)
		.values([
			{ id: U1, householdId: H, email: 'u1@x.test', name: 'One' },
			{ id: U2, householdId: H, email: 'u2@x.test', name: 'Two' }
		])
		.run();
	db.insert(schema.contact)
		.values([
			{ id: 'c-shared', householdId: H, createdBy: U1, visibility: 'shared', displayName: 'S' },
			{ id: 'c-priv', householdId: H, createdBy: U1, visibility: 'private', displayName: 'P' }
		])
		.run();
	repo = createDrizzleGiftRepository(db);
});

describe('createDrizzleGiftRepository', () => {
	it('reads a gift back as it was stored', async () => {
		const stored = gift({
			id: 'g-1',
			state: 'given',
			note: 'The black one',
			url: 'https://shop.example',
			givenOn: '2023-10-12',
			occasion: 'birthday',
			createdAt: 5,
			updatedAt: 6
		});
		await repo.insert(stored);
		expect(await repo.findVisibleTo(viewerU1, 'c-shared', 'g-1')).toEqual(stored);
	});

	it('names the giver to whoever sees them, and only *vergeben* to anyone else (§2.25.12)', async () => {
		await repo.insert(gift({ id: 'g-1', giverContactId: 'c-priv', createdAt: 1 }));
		await repo.insert(gift({ id: 'g-2', giverIsHousehold: true, createdAt: 2 }));

		expect(await repo.findVisibleTo(viewerU1, 'c-shared', 'g-1')).toMatchObject({
			giverContactId: 'c-priv',
			giverName: 'P'
		});
		// U2 cannot see U1's private person: the gift is given, by nobody they may know.
		expect(await repo.findVisibleTo(viewerU2, 'c-shared', 'g-1')).toMatchObject({
			giverContactId: 'c-priv',
			giverName: null
		});
		expect(await repo.listForContactVisibleTo(viewerU2, 'c-shared')).toMatchObject([
			{ id: 'g-2', giverIsHousehold: true, giverName: null },
			{ id: 'g-1', giverName: null }
		]);
	});

	it('keeps the giver someone else cannot see through their edit, and changes it on update', async () => {
		await repo.insert(gift({ id: 'g-1', giverContactId: 'c-priv' }));
		const seen = await repo.findVisibleTo(viewerU2, 'c-shared', 'g-1');
		await repo.update(H, { ...seen!, title: 'Kettle' });
		expect(await repo.findVisibleTo(viewerU1, 'c-shared', 'g-1')).toMatchObject({
			title: 'Kettle',
			giverName: 'P'
		});

		await repo.update(H, { ...seen!, giverContactId: null, giverIsHousehold: true });
		expect(await repo.findVisibleTo(viewerU1, 'c-shared', 'g-1')).toMatchObject({
			giverContactId: null,
			giverIsHousehold: true
		});
	});

	it('reads each kind of when back as it was stored, and changes it on update', async () => {
		const whens = [
			{ kind: 'from_age', age: 8 },
			{ kind: 'at_age', age: 18 },
			{ kind: 'on_date', on: '2027-12-24' },
			{ kind: 'later' }
		] as const;
		for (const [i, when] of whens.entries()) {
			await repo.insert(gift({ id: `g-${i}`, when }));
			expect(await repo.findVisibleTo(viewerU1, 'c-shared', `g-${i}`)).toEqual(
				gift({ id: `g-${i}`, when })
			);
		}
		await repo.update(H, gift({ id: 'g-0', when: null }));
		expect((await repo.findVisibleTo(viewerU1, 'c-shared', 'g-0'))?.when).toBeNull();
	});

	it('hides a private gift from other members, but not from its author', async () => {
		await repo.insert(gift({ id: 'g-priv', visibility: 'private' }));
		expect(await repo.findVisibleTo(viewerU2, 'c-shared', 'g-priv')).toBeNull();
		expect(await repo.listForContactVisibleTo(viewerU2, 'c-shared')).toEqual([]);
		expect(await repo.findVisibleTo(viewerU1, 'c-shared', 'g-priv')).not.toBeNull();
	});

	it('hides a gift on a person the viewer cannot see, however it is shared', async () => {
		await repo.insert(gift({ id: 'g-1', contactId: 'c-priv' }));
		expect(await repo.findVisibleTo(viewerU2, 'c-priv', 'g-1')).toBeNull();
		expect(await repo.listForContactVisibleTo(viewerU2, 'c-priv')).toEqual([]);
	});

	it('finds a gift only on the person it is for', async () => {
		await repo.insert(gift({ id: 'g-1', contactId: 'c-priv' }));
		expect(await repo.findVisibleTo(viewerU1, 'c-shared', 'g-1')).toBeNull();
	});

	it('lists ideas newest first, then given and received gifts newest day first', async () => {
		await repo.insert(gift({ id: 'idea-old', createdAt: 1 }));
		await repo.insert(gift({ id: 'idea-new', createdAt: 9 }));
		await repo.insert(gift({ id: 'given-2023', state: 'given', givenOn: '2023-10-12' }));
		await repo.insert(gift({ id: 'recv-2025', state: 'received', givenOn: '2025-12-24' }));
		await repo.insert(gift({ id: 'given-2024', state: 'given', givenOn: '2024-12-24' }));
		const ids = (await repo.listForContactVisibleTo(viewerU1, 'c-shared')).map((g) => g.id);
		expect(ids).toEqual(['idea-new', 'idea-old', 'recv-2025', 'given-2024', 'given-2023']);
	});

	it('updates and removes a gift', async () => {
		await repo.insert(gift({ id: 'g-1' }));
		await repo.update(H, gift({ id: 'g-1', state: 'given', givenOn: '2026-10-18', updatedAt: 7 }));
		expect(await repo.findVisibleTo(viewerU1, 'c-shared', 'g-1')).toMatchObject({
			state: 'given',
			givenOn: '2026-10-18',
			updatedAt: 7
		});
		await repo.remove(H, 'g-1');
		expect(await repo.findVisibleTo(viewerU1, 'c-shared', 'g-1')).toBeNull();
	});

	it('moves a gift to another of the household’s people, out of its group (D22)', async () => {
		db.insert(schema.giftGroup)
			.values({ id: 'grp', householdId: H, createdBy: U1, title: 'Scarf' })
			.run();
		await repo.insert(gift({ id: 'g-1', state: 'bought', groupId: 'grp' }));
		await repo.update(H, gift({ id: 'g-1', state: 'bought', contactId: 'c-priv', groupId: null }));
		expect(await repo.findVisibleTo(viewerU1, 'c-shared', 'g-1')).toBeNull();
		expect(await repo.findVisibleTo(viewerU1, 'c-priv', 'g-1')).toMatchObject({ groupId: null });
	});

	it('never moves a gift to a person of another household', async () => {
		db.insert(schema.household).values({ id: 'H2', name: 'Other' }).run();
		db.insert(schema.contact)
			.values({
				id: 'c-other',
				householdId: 'H2',
				createdBy: U1,
				visibility: 'shared',
				displayName: 'O'
			})
			.run();
		await repo.insert(gift({ id: 'g-1', state: 'bought' }));
		await repo.update(
			H,
			gift({ id: 'g-1', state: 'bought', contactId: 'c-other', title: 'Moved' })
		);
		expect(await repo.findVisibleTo(viewerU1, 'c-shared', 'g-1')).toMatchObject({
			title: 'Teapot'
		});
	});

	it('keeps where a bought gift is stored, and changes it on update (D20)', async () => {
		await repo.insert(gift({ id: 'g-1', state: 'bought', storedAt: 'Estrich' }));
		expect((await repo.findVisibleTo(viewerU1, 'c-shared', 'g-1'))?.storedAt).toBe('Estrich');
		await repo.update(H, gift({ id: 'g-1', state: 'idea', storedAt: null }));
		expect((await repo.findVisibleTo(viewerU1, 'c-shared', 'g-1'))?.storedAt).toBeNull();
	});

	it('keeps what a gift was worth, whole, and changes or clears it on update (§2.25.16)', async () => {
		await repo.insert(gift({ id: 'g-1', state: 'given', value: 45 }));
		expect((await repo.findVisibleTo(viewerU1, 'c-shared', 'g-1'))?.value).toBe(45);
		await repo.update(H, gift({ id: 'g-1', state: 'given', value: 0 }));
		expect((await repo.findVisibleTo(viewerU1, 'c-shared', 'g-1'))?.value).toBe(0);
		await repo.update(H, gift({ id: 'g-1', state: 'given', value: null }));
		expect((await repo.findVisibleTo(viewerU1, 'c-shared', 'g-1'))?.value).toBeNull();
	});

	it('keeps the stock item a gift was taken from through an update (§2.25.17)', async () => {
		db.insert(schema.giftStockItem)
			.values({ id: 'st-1', householdId: H, createdBy: U1, title: 'Lego', count: 2 })
			.run();
		await repo.insert(gift({ id: 'g-1', state: 'bought', stockItemId: 'st-1' }));
		expect((await repo.findVisibleTo(viewerU1, 'c-shared', 'g-1'))?.stockItemId).toBe('st-1');
		await repo.update(H, gift({ id: 'g-1', state: 'given', givenOn: '2026-12-24' }));
		expect((await repo.findVisibleTo(viewerU1, 'c-shared', 'g-1'))?.stockItemId).toBe('st-1');
	});

	describe('listStoredPlacesVisibleTo', () => {
		it('names each place once, latest used first', async () => {
			await repo.insert(gift({ id: 'g-1', state: 'bought', storedAt: 'Estrich', updatedAt: 1 }));
			await repo.insert(gift({ id: 'g-2', state: 'given', storedAt: 'Keller', updatedAt: 2 }));
			await repo.insert(gift({ id: 'g-3', state: 'bought', storedAt: 'Estrich', updatedAt: 3 }));
			await repo.insert(gift({ id: 'g-4', state: 'idea' }));
			expect(await repo.listStoredPlacesVisibleTo(viewerU1)).toEqual(['Estrich', 'Keller']);
		});

		it('never names the place of a gift the viewer may not see', async () => {
			await repo.insert(
				gift({ id: 'g-1', visibility: 'private', state: 'bought', storedAt: 'Tresor' })
			);
			await repo.insert(
				gift({ id: 'g-2', contactId: 'c-priv', state: 'bought', storedAt: 'Safe' })
			);
			await repo.insert(gift({ id: 'g-3', state: 'bought', storedAt: 'Estrich' }));
			expect(await repo.listStoredPlacesVisibleTo(viewerU2)).toEqual(['Estrich']);
			expect(await repo.listStoredPlacesVisibleTo(viewerU1)).toEqual(
				expect.arrayContaining(['Tresor', 'Safe'])
			);
		});
	});

	it('goes with the person it is for', async () => {
		await repo.insert(gift({ id: 'g-1' }));
		db.delete(schema.contact).run();
		expect(await repo.findVisibleTo(viewerU1, 'c-shared', 'g-1')).toBeNull();
	});

	describe('listOpenIdeaWhensVisibleTo', () => {
		it('reads the when of every open idea of each person asked about, with their birth', async () => {
			db.insert(schema.contact)
				.values({ id: 'c-other', householdId: H, createdBy: U1, displayName: 'O' })
				.run();
			db.update(schema.contact)
				.set({ birthDate: '2022-03-14', birthDatePrecision: 'full' })
				.where(eq(schema.contact.id, 'c-shared'))
				.run();
			await repo.insert(gift({ id: 'i-1', when: { kind: 'at_age', age: 10 } }));
			await repo.insert(gift({ id: 'i-2' }));
			await repo.insert(gift({ id: 'given', state: 'given', givenOn: '2024-12-24' }));
			await repo.insert(gift({ id: 'recv', state: 'received', givenOn: '2025-12-24' }));
			await repo.insert(gift({ id: 'i-other', contactId: 'c-other' }));

			const whens = await repo.listOpenIdeaWhensVisibleTo(viewerU1, ['c-shared', 'c-priv']);
			const birth = { value: '2022-03-14', precision: 'full' as const };
			expect(whens).toHaveLength(2);
			expect(whens).toContainEqual({
				contactId: 'c-shared',
				when: { kind: 'at_age', age: 10 },
				whenCheckedOn: null,
				createdAt: 0,
				birth
			});
			expect(whens).toContainEqual({
				contactId: 'c-shared',
				when: null,
				whenCheckedOn: null,
				createdAt: 0,
				birth
			});
		});

		it('reads only the ideas the viewer may see', async () => {
			await repo.insert(gift({ id: 'i-shared' }));
			await repo.insert(gift({ id: 'i-mine', visibility: 'private', createdBy: U2 }));
			await repo.insert(gift({ id: 'i-theirs', visibility: 'private' }));
			await repo.insert(gift({ id: 'i-hidden-person', contactId: 'c-priv' }));

			const whens = await repo.listOpenIdeaWhensVisibleTo(viewerU2, ['c-shared', 'c-priv']);
			expect(whens.map((w) => w.contactId)).toEqual(['c-shared', 'c-shared']);
		});

		it('asks nothing of the database for nobody', async () => {
			expect(await repo.listOpenIdeaWhensVisibleTo(viewerU1, [])).toEqual([]);
		});
	});

	describe('listOpenIdeasVisibleTo', () => {
		it('reads every open idea with whom it is for, newest noted first', async () => {
			db.insert(schema.contact)
				.values({
					id: 'c-other',
					householdId: H,
					createdBy: U1,
					displayName: 'O',
					avatarPhotoId: 'photo-o'
				})
				.run();
			await repo.insert(gift({ id: 'old', createdAt: 1 }));
			await repo.insert(gift({ id: 'new', contactId: 'c-other', createdAt: 2 }));
			await repo.insert(gift({ id: 'given', state: 'given', givenOn: '2024-12-24' }));
			await repo.insert(gift({ id: 'recv', state: 'received', givenOn: '2025-12-24' }));

			const ideas = await repo.listOpenIdeasVisibleTo(viewerU1);
			expect(ideas.map((i) => [i.id, i.contactName, i.avatarPhotoId])).toEqual([
				['new', 'O', 'photo-o'],
				['old', 'S', null]
			]);
			expect(ideas[1]).toEqual({
				...gift({ id: 'old', createdAt: 1 }),
				contactName: 'S',
				avatarPhotoId: null,
				birth: null
			});
		});

		it('reads only the ideas the viewer may see', async () => {
			await repo.insert(gift({ id: 'i-shared', createdAt: 2 }));
			await repo.insert(gift({ id: 'i-mine', visibility: 'private', createdBy: U2, createdAt: 1 }));
			await repo.insert(gift({ id: 'i-theirs', visibility: 'private' }));
			await repo.insert(gift({ id: 'i-hidden-person', contactId: 'c-priv' }));

			expect((await repo.listOpenIdeasVisibleTo(viewerU2)).map((i) => i.id)).toEqual([
				'i-shared',
				'i-mine'
			]);
		});

		it('leaves out the ideas of an archived person', async () => {
			db.insert(schema.contact)
				.values({ id: 'c-gone', householdId: H, createdBy: U1, displayName: 'G', archivedAt: 5 })
				.run();
			await repo.insert(gift({ id: 'i-gone', contactId: 'c-gone' }));
			expect(await repo.listOpenIdeasVisibleTo(viewerU1)).toEqual([]);
		});
	});

	describe('listPlannedVisibleTo', () => {
		it('reads the open and the bought gifts, never a given or received one', async () => {
			await repo.insert(gift({ id: 'idea', createdAt: 1 }));
			await repo.insert(gift({ id: 'bought', state: 'bought', createdAt: 2 }));
			await repo.insert(gift({ id: 'given', state: 'given', givenOn: '2024-12-24' }));
			await repo.insert(
				gift({ id: 'private', state: 'bought', visibility: 'private', createdBy: U2 })
			);

			const planned = await repo.listPlannedVisibleTo(viewerU1);
			expect(planned.map((g) => [g.id, g.contactName])).toEqual([
				['bought', 'S'],
				['idea', 'S']
			]);
		});
	});

	describe('several givers', () => {
		beforeEach(() => {
			db.insert(schema.contact)
				.values([
					{ id: 'c-a', householdId: H, createdBy: U1, displayName: 'Ada' },
					{ id: 'c-b', householdId: H, createdBy: U1, displayName: 'Bo' }
				])
				.run();
		});

		const together = (names: [string, string][]) =>
			names.map(([contactId, name]) => ({ contactId, name, leftName: null }));

		it('reads the givers beside the first back in the order they were stored', async () => {
			await repo.insert(
				gift({
					id: 'g-1',
					giverContactId: 'c-a',
					coGivers: together([
						['c-b', 'Bo'],
						['c-priv', 'P']
					])
				})
			);
			const read = await repo.findVisibleTo(viewerU1, 'c-shared', 'g-1');
			expect(read).toMatchObject({
				giverName: 'Ada',
				coGivers: [
					{ contactId: 'c-b', name: 'Bo' },
					{ contactId: 'c-priv', name: 'P' }
				]
			});
		});

		it('gives a giver out of the viewer’s sight no name, though the gift stays whole', async () => {
			await repo.insert(
				gift({ id: 'g-1', giverContactId: 'c-a', coGivers: together([['c-priv', 'P']]) })
			);
			const read = await repo.findVisibleTo(viewerU2, 'c-shared', 'g-1');
			expect(read?.coGivers).toEqual([{ contactId: 'c-priv', name: null, leftName: null }]);
		});

		it('replaces the givers beside the first on update, and drops them with the gift', async () => {
			await repo.insert(
				gift({ id: 'g-1', giverContactId: 'c-a', coGivers: together([['c-b', 'Bo']]) })
			);
			const stored = (await repo.findVisibleTo(viewerU1, 'c-shared', 'g-1'))!;
			await repo.update(H, { ...stored, coGivers: [] });
			expect((await repo.findVisibleTo(viewerU1, 'c-shared', 'g-1'))?.coGivers).toEqual([]);

			await repo.update(H, { ...stored, coGivers: together([['c-b', 'Bo']]) });
			await repo.remove(H, 'g-1');
			expect(db.select().from(schema.giftCoGiver).all()).toEqual([]);
		});

		it('lists a gift on the *Schenkt* tab of each of its givers, first or beside', async () => {
			await repo.insert(
				gift({ id: 'g-1', giverContactId: 'c-a', coGivers: together([['c-b', 'Bo']]) })
			);
			await repo.insert(gift({ id: 'g-2', giverContactId: 'c-b' }));
			expect((await repo.listGivenByVisibleTo(viewerU1, 'c-a')).map((g) => g.id)).toEqual(['g-1']);
			const bos = await repo.listGivenByVisibleTo(viewerU1, 'c-b');
			expect(bos.map((g) => g.id).sort()).toEqual(['g-1', 'g-2']);
			expect(bos.find((g) => g.id === 'g-1')?.coGivers).toEqual(together([['c-b', 'Bo']]));
		});
	});

	describe('listGivenByVisibleTo', () => {
		beforeEach(() => {
			db.insert(schema.contact)
				.values([
					{ id: 'c-giver', householdId: H, createdBy: U1, displayName: 'Giver' },
					{ id: 'c-u2', householdId: H, createdBy: U1, displayName: 'Two' }
				])
				.run();
			db.update(schema.user).set({ selfContactId: 'c-u2' }).where(eq(schema.user.id, U2)).run();
		});

		it('reads what the person gives and to whom, open ones and earlier ones, newest noted first', async () => {
			await repo.insert(gift({ id: 'old', giverContactId: 'c-giver', createdAt: 1 }));
			await repo.insert(
				gift({ id: 'new', giverContactId: 'c-giver', contactId: 'c-u2', createdAt: 2 })
			);
			await repo.insert(
				gift({
					id: 'was',
					giverContactId: 'c-giver',
					state: 'given',
					givenOn: '2025-12-24',
					createdAt: 3
				})
			);
			await repo.insert(gift({ id: 'else', giverContactId: 'c-u2' }));
			await repo.insert(gift({ id: 'none' }));

			const gives = await repo.listGivenByVisibleTo(viewerU1, 'c-giver');
			expect(gives.map((g) => [g.id, g.contactName])).toEqual([
				['was', 'S'],
				['new', 'Two'],
				['old', 'S']
			]);
		});

		it('keeps a gift hidden from its recipient hidden in the giver’s tab too', async () => {
			await repo.insert(
				gift({
					id: 'surprise',
					giverContactId: 'c-giver',
					contactId: 'c-u2',
					hiddenFromRecipient: true
				})
			);
			expect((await repo.listGivenByVisibleTo(viewerU2, 'c-giver')).map((g) => g.id)).toEqual([]);
			expect((await repo.listGivenByVisibleTo(viewerU1, 'c-giver')).map((g) => g.id)).toEqual([
				'surprise'
			]);
		});

		it('reads only what the viewer may see: no private gift of another, none on a hidden person', async () => {
			await repo.insert(gift({ id: 'shared', giverContactId: 'c-giver' }));
			await repo.insert(
				gift({ id: 'theirs', giverContactId: 'c-giver', visibility: 'private', createdBy: U1 })
			);
			await repo.insert(gift({ id: 'on-hidden', giverContactId: 'c-giver', contactId: 'c-priv' }));
			expect((await repo.listGivenByVisibleTo(viewerU2, 'c-giver')).map((g) => g.id)).toEqual([
				'shared'
			]);
		});
	});

	describe('listGivenForOccasionVisibleTo', () => {
		const SINCE = '2049-05-11';
		const christmas = (over: Partial<Gift>) =>
			gift({ state: 'given', occasion: 'christmas', givenOn: '2049-12-24', ...over });
		const idsFor = async (viewer: Viewer) =>
			(await repo.listGivenForOccasionVisibleTo(viewer, 'christmas', SINCE)).map((g) => g.id);

		it("a given Christmas gift since the day is returned with its person's name", async () => {
			const stored = christmas({
				id: 'g-1',
				coGivers: [{ contactId: 'c-shared', name: 'S', leftName: null }]
			});
			await repo.insert(stored);
			expect(await repo.listGivenForOccasionVisibleTo(viewerU1, 'christmas', SINCE)).toEqual([
				{ ...stored, contactName: 'S' }
			]);
		});

		it('a gift given the day before since is not returned', async () => {
			await repo.insert(christmas({ id: 'g-1', givenOn: '2049-05-10' }));
			expect(await idsFor(viewerU1)).toEqual([]);
		});

		it('a gift given on the day itself is returned', async () => {
			await repo.insert(christmas({ id: 'g-1', givenOn: SINCE }));
			expect(await idsFor(viewerU1)).toEqual(['g-1']);
		});

		it('a birthday gift is not returned', async () => {
			await repo.insert(christmas({ id: 'g-1', occasion: 'birthday' }));
			expect(await idsFor(viewerU1)).toEqual([]);
		});

		it('an idea, a bought and a received gift are not returned', async () => {
			await repo.insert(christmas({ id: 'idea', state: 'idea', givenOn: null }));
			await repo.insert(christmas({ id: 'bought', state: 'bought', givenOn: null }));
			await repo.insert(christmas({ id: 'received', state: 'received' }));
			expect(await idsFor(viewerU1)).toEqual([]);
		});

		it("another member's private gift is not returned", async () => {
			await repo.insert(christmas({ id: 'g-1', visibility: 'private' }));
			expect(await idsFor(viewerU2)).toEqual([]);
			expect(await idsFor(viewerU1)).toEqual(['g-1']);
		});

		it('a surprise kept from the viewer is not returned', async () => {
			db.update(schema.user).set({ selfContactId: 'c-shared' }).where(eq(schema.user.id, U2)).run();
			await repo.insert(christmas({ id: 'g-1', hiddenFromRecipient: true }));
			expect(await idsFor(viewerU2)).toEqual([]);
			expect(await idsFor(viewerU1)).toEqual(['g-1']);
		});

		it("an archived person's gift is not returned", async () => {
			db.update(schema.contact)
				.set({ archivedAt: 5 })
				.where(eq(schema.contact.id, 'c-shared'))
				.run();
			await repo.insert(christmas({ id: 'g-1' }));
			expect(await idsFor(viewerU1)).toEqual([]);
		});

		it("another household's gift is not returned", async () => {
			db.insert(schema.household).values({ id: 'h-2', name: 'Other' }).run();
			db.insert(schema.user)
				.values({ id: 'u-3', householdId: 'h-2', email: 'u3@x.test', name: 'Three' })
				.run();
			db.insert(schema.contact)
				.values({ id: 'c-other', householdId: 'h-2', createdBy: 'u-3', displayName: 'O' })
				.run();
			await repo.insert(christmas({ id: 'g-1', contactId: 'c-other', createdBy: 'u-3' }));
			expect(await idsFor(viewerU1)).toEqual([]);
			expect(await idsFor({ id: 'u-3', householdId: 'h-2' })).toEqual(['g-1']);
		});

		it('two gifts come newest day first', async () => {
			await repo.insert(christmas({ id: 'older', givenOn: '2049-09-30', createdAt: 2 }));
			await repo.insert(christmas({ id: 'newer', givenOn: '2049-10-02', createdAt: 1 }));
			expect(await idsFor(viewerU1)).toEqual(['newer', 'older']);
		});

		it('two gifts of one day come newest noted first', async () => {
			await repo.insert(christmas({ id: 'first', createdAt: 1 }));
			await repo.insert(christmas({ id: 'second', createdAt: 2 }));
			expect(await idsFor(viewerU1)).toEqual(['second', 'first']);
		});
	});

	describe('in the calendar feed', () => {
		// Christmas 2026 is 90 days off on 25 September: every idea below is near.
		const near = { when: { kind: 'on_date', on: '2026-12-24' } } as const;
		const feedOf = (viewer: Viewer, selfContactId: string | null = null) =>
			calendarFeed(
				{
					dates: { listSourcesVisibleTo: async () => [] },
					todos: { listOpenVisibleTo: async () => [] },
					gifts: repo,
					plans: { listOpenVisibleTo: async () => [] },
					clock: { now: () => Date.UTC(2026, 10, 1) }
				},
				{
					viewer,
					translate: createTranslator('en'),
					intlLocale: 'en-GB',
					selfContactId,
					origin: 'https://stella.example'
				}
			);

		it('carries a shared idea to every member, a private one only to its author', async () => {
			await repo.insert(gift({ ...near, id: 'i-shared', title: 'Snow globe' }));
			await repo.insert(gift({ ...near, id: 'i-priv', title: 'Locket', visibility: 'private' }));
			const mine = await feedOf(viewerU1);
			const theirs = await feedOf(viewerU2);
			expect(mine).toContain('SUMMARY:Gift idea: Locket (S)');
			expect(theirs).toContain('SUMMARY:Gift idea: Snow globe (S)');
			expect(theirs).not.toContain('Locket');
		});

		it('never carries an idea on a person the member cannot see, or an archived one', async () => {
			db.insert(schema.contact)
				.values({ id: 'c-gone', householdId: H, createdBy: U1, displayName: 'G', archivedAt: 5 })
				.run();
			await repo.insert(gift({ ...near, id: 'i-hidden', title: 'Kite', contactId: 'c-priv' }));
			await repo.insert(gift({ ...near, id: 'i-gone', title: 'Scarf', contactId: 'c-gone' }));
			expect(await feedOf(viewerU2)).not.toContain('Kite');
			expect(await feedOf(viewerU1)).not.toContain('Scarf');
		});

		it('never carries an idea to the member it is for', async () => {
			await repo.insert(gift({ ...near, id: 'i-me', title: 'Watch' }));
			db.update(schema.user).set({ selfContactId: 'c-shared' }).where(eq(schema.user.id, U2)).run();
			expect(await feedOf(viewerU2, 'c-shared')).not.toContain('Watch');
			expect(await feedOf(viewerU1)).toContain('Watch');
		});
	});

	describe('listStoryPageForContactVisibleTo', () => {
		beforeEach(async () => {
			await repo.insert(gift({ id: 'idea', createdAt: 99 }));
			await repo.insert(gift({ id: 'a', state: 'given', givenOn: '2025-10-18', createdAt: 1 }));
			await repo.insert(gift({ id: 'b', state: 'received', givenOn: '2025-10-18', createdAt: 2 }));
			await repo.insert(gift({ id: 'c', state: 'given', givenOn: '2024-12-24', createdAt: 3 }));
			await repo.insert(
				gift({ id: 'd', state: 'given', givenOn: '2023-01-01', visibility: 'private' })
			);
		});
		const page = async (viewer: Viewer, before?: { givenOn: string; createdAt: number }) =>
			(await repo.listStoryPageForContactVisibleTo(viewer, 'c-shared', { limit: 2, before })).map(
				(g) => g.id
			);

		it('reads given and received gifts in the story’s order, never an idea', async () => {
			expect(await page(viewerU1)).toEqual(['b', 'a']);
		});

		it('resumes strictly after the last one read', async () => {
			expect(await page(viewerU1, { givenOn: '2025-10-18', createdAt: 1 })).toEqual(['c', 'd']);
			expect(await page(viewerU1, { givenOn: '2025-10-18', createdAt: 2 })).toEqual(['a', 'c']);
		});

		it('leaves out a private gift of somebody else', async () => {
			expect(await page(viewerU2, { givenOn: '2024-12-24', createdAt: 3 })).toEqual([]);
		});
	});
});

describe('gift writes are scoped to the household', () => {
	const OTHER = 'household-2';
	const OUT: Viewer = { id: 'u-out', householdId: OTHER };

	async function giftOfAnotherHousehold() {
		db.insert(schema.household).values({ id: OTHER, name: 'Other' }).run();
		db.insert(schema.user)
			.values({ id: OUT.id, householdId: OTHER, email: 'out@x.test', name: 'Out' })
			.run();
		db.insert(schema.contact)
			.values({
				id: 'c-out',
				householdId: OTHER,
				createdBy: OUT.id,
				visibility: 'shared',
				displayName: 'Out'
			})
			.run();
		const stored = gift({ id: 'g-out', contactId: 'c-out', createdBy: OUT.id, title: 'Theirs' });
		await repo.insert(stored);
		return stored;
	}

	it('update leaves another household’s gift and its co-givers alone', async () => {
		const stored = await giftOfAnotherHousehold();
		await repo.update(H, {
			...stored,
			title: 'Overwritten',
			coGivers: [{ contactId: 'c-out', leftName: null, name: 'Out' }]
		});
		expect(await repo.findVisibleTo(OUT, 'c-out', 'g-out')).toEqual(stored);
	});

	it('remove leaves another household’s gift alone', async () => {
		await giftOfAnotherHousehold();
		await repo.remove(H, 'g-out');
		expect(await repo.findVisibleTo(OUT, 'c-out', 'g-out')).toMatchObject({ title: 'Theirs' });
	});

	it('update and remove still work for the gift’s own household', async () => {
		await repo.insert(gift({ id: 'g-1' }));
		await repo.update(H, gift({ id: 'g-1', title: 'Kettle' }));
		expect(await repo.findVisibleTo(viewerU1, 'c-shared', 'g-1')).toMatchObject({
			title: 'Kettle'
		});
		await repo.remove(H, 'g-1');
		expect(await repo.findVisibleTo(viewerU1, 'c-shared', 'g-1')).toBeNull();
	});
});
