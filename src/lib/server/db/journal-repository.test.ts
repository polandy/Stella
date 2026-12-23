import { beforeEach, describe, expect, it } from 'bun:test';
import { Database } from 'bun:sqlite';
import { eq } from 'drizzle-orm';
import { drizzle, type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import type { Viewer } from '../access/visibility';
import {
	saveJournalEntry,
	listJournalForContact,
	listJournalPage,
	type JournalAuthor
} from '../domain/journal/journal';
import { createDrizzleJournalRepository } from './journal-repository';
import { systemClock } from '../clock';
import * as schema from './schema';
import { createSqliteUnitOfWork } from './unit-of-work';
import type { UnitOfWork } from '../domain/unit-of-work';

const H = 'household-1';
const U1 = 'user-1';
const U2 = 'user-2';
const author1: JournalAuthor = { userId: U1, householdId: H, defaultVisibility: 'shared' };
const author2: JournalAuthor = { userId: U2, householdId: H, defaultVisibility: 'shared' };
const viewerU1: Viewer = { id: U1, householdId: H };
const viewerU2: Viewer = { id: U2, householdId: H };

let db: BunSQLiteDatabase<typeof schema>;
let uow: UnitOfWork;
let ids: { next: () => string };

function deps() {
	return { journal: createDrizzleJournalRepository(db, ids), uow, ids, clock: systemClock };
}

beforeEach(() => {
	const sqlite = new Database(':memory:');
	sqlite.exec('PRAGMA foreign_keys = ON;');
	db = drizzle(sqlite, { schema });
	uow = createSqliteUnitOfWork(db, sqlite);
	migrate(db, { migrationsFolder: './drizzle' });
	db.insert(schema.household).values({ id: H, name: 'H' }).run();
	db.insert(schema.user)
		.values([
			{ id: U1, householdId: H, email: 'u1@x.test', name: 'One' },
			{ id: U2, householdId: H, email: 'u2@x.test', name: 'Two' }
		])
		.run();
	db.insert(schema.contact)
		.values({ id: 'kid', householdId: H, createdBy: U1, visibility: 'shared', displayName: 'Kid' })
		.run();

	let n = 0;
	ids = { next: () => `j-${++n}` };
});

describe('journal repository + upsert', () => {
	it('re-saving the same day/visibility slot edits the existing row', async () => {
		const first = await saveJournalEntry(deps(), author1, {
			contactId: 'kid',
			entryDate: '2026-07-11',
			body: 'first steps'
		});
		const second = await saveJournalEntry(deps(), author1, {
			contactId: 'kid',
			entryDate: '2026-07-11',
			body: 'first steps, in the garden',
			title: 'Big day'
		});
		expect(second).toBe(first);

		const list = await listJournalForContact(deps(), viewerU1, 'kid');
		expect(list).toHaveLength(1);
		expect(list[0]).toMatchObject({ body: 'first steps, in the garden', title: 'Big day' });
	});

	it('orders newest entry-date first', async () => {
		await saveJournalEntry(deps(), author1, {
			contactId: 'kid',
			entryDate: '2026-07-01',
			body: 'a'
		});
		await saveJournalEntry(deps(), author1, {
			contactId: 'kid',
			entryDate: '2026-07-11',
			body: 'b'
		});
		const list = await listJournalForContact(deps(), viewerU1, 'kid');
		expect(list.map((e) => e.entryDate)).toEqual(['2026-07-11', '2026-07-01']);
	});

	it('hides a private entry from other members but shows it to its author', async () => {
		await saveJournalEntry(deps(), author1, {
			contactId: 'kid',
			entryDate: '2026-07-11',
			body: 'shared moment',
			visibility: 'shared'
		});
		await saveJournalEntry(deps(), author1, {
			contactId: 'kid',
			entryDate: '2026-07-11',
			body: 'private thought',
			visibility: 'private'
		});

		const asAuthor = await listJournalForContact(deps(), viewerU1, 'kid');
		expect(asAuthor).toHaveLength(2);

		const asOther = await listJournalForContact(deps(), viewerU2, 'kid');
		expect(asOther.map((e) => e.body)).toEqual(['shared moment']);
	});

	it('lets each member keep their own entry for the same day', async () => {
		await saveJournalEntry(deps(), author1, {
			contactId: 'kid',
			entryDate: '2026-07-11',
			body: 'from u1'
		});
		await saveJournalEntry(deps(), author2, {
			contactId: 'kid',
			entryDate: '2026-07-11',
			body: 'from u2'
		});
		const list = await listJournalForContact(deps(), viewerU1, 'kid');
		expect(list).toHaveLength(2);
	});

	it('hides the whole journal when the parent contact is private to someone else', async () => {
		db.insert(schema.contact)
			.values({
				id: 'secret',
				householdId: H,
				createdBy: U1,
				visibility: 'private',
				displayName: 'Secret'
			})
			.run();
		await saveJournalEntry(deps(), author1, {
			contactId: 'secret',
			entryDate: '2026-07-11',
			body: 'hidden'
		});

		expect(await listJournalForContact(deps(), viewerU2, 'secret')).toHaveLength(0);
		expect(await listJournalForContact(deps(), viewerU1, 'secret')).toHaveLength(1);
	});

	it('paginates newest-first via keyset cursor without gaps or repeats', async () => {
		for (const d of ['2026-06-20', '2026-06-27', '2026-07-04', '2026-07-11', '2026-07-18']) {
			await saveJournalEntry(deps(), author1, {
				contactId: 'kid',
				entryDate: d,
				body: `entry ${d}`
			});
		}

		const page1 = await listJournalPage(deps(), viewerU1, 'kid', { limit: 2 });
		expect(page1.entries.map((e) => e.entryDate)).toEqual(['2026-07-18', '2026-07-11']);
		expect(page1.nextCursor).not.toBeNull();

		const page2 = await listJournalPage(deps(), viewerU1, 'kid', {
			limit: 2,
			before: page1.nextCursor!
		});
		expect(page2.entries.map((e) => e.entryDate)).toEqual(['2026-07-04', '2026-06-27']);

		const page3 = await listJournalPage(deps(), viewerU1, 'kid', {
			limit: 2,
			before: page2.nextCursor!
		});
		expect(page3.entries.map((e) => e.entryDate)).toEqual(['2026-06-20']);
		expect(page3.nextCursor).toBeNull();
	});

	it('pagination applies the same visibility scoping', async () => {
		await saveJournalEntry(deps(), author1, {
			contactId: 'kid',
			entryDate: '2026-07-11',
			body: 'private thought',
			visibility: 'private'
		});
		await saveJournalEntry(deps(), author1, {
			contactId: 'kid',
			entryDate: '2026-07-04',
			body: 'shared moment',
			visibility: 'shared'
		});

		const asOther = await listJournalPage(deps(), viewerU2, 'kid', { limit: 10 });
		expect(asOther.entries.map((e) => e.body)).toEqual(['shared moment']);
	});

	it('replaceMentions stores links and overwrites them wholesale', async () => {
		db.insert(schema.contact)
			.values([
				{ id: 'ada', householdId: H, createdBy: U1, visibility: 'shared', displayName: 'Ada' },
				{ id: 'bo', householdId: H, createdBy: U1, visibility: 'shared', displayName: 'Bo' }
			])
			.run();
		const repo = createDrizzleJournalRepository(db, ids);
		const id = await saveJournalEntry(deps(), author1, {
			contactId: 'kid',
			entryDate: '2026-07-11',
			body: 'x'
		});

		await repo.replaceMentions(H, id, ['ada', 'bo']);
		expect((await repo.listMentionedContactIds(id)).sort()).toEqual(['ada', 'bo']);

		await repo.replaceMentions(H, id, ['ada']); // wholesale replace, not append
		expect(await repo.listMentionedContactIds(id)).toEqual(['ada']);

		await repo.replaceMentions(H, id, []);
		expect(await repo.listMentionedContactIds(id)).toEqual([]);
	});

	it('updateOwn edits only the author’s own entry, leaving day/visibility untouched', async () => {
		const repo = createDrizzleJournalRepository(db, ids);
		const id = await saveJournalEntry(deps(), author1, {
			contactId: 'kid',
			entryDate: '2026-07-11',
			body: 'draft',
			title: 'Old'
		});

		expect(
			await repo.updateOwn({
				householdId: H,
				authorId: U2,
				id,
				title: 'Hijacked',
				body: 'nope',
				updatedAt: 2000
			})
		).toBe(false); // not U2's

		expect(
			await repo.updateOwn({
				householdId: H,
				authorId: U1,
				id,
				title: 'New title',
				body: 'expanded',
				updatedAt: 2000
			})
		).toBe(true);

		const [entry] = await listJournalForContact(deps(), viewerU1, 'kid');
		expect(entry).toMatchObject({
			title: 'New title',
			body: 'expanded',
			updatedAt: 2000,
			entryDate: '2026-07-11',
			visibility: 'shared'
		});
	});
});

describe('journal writes are scoped to the household', () => {
	const OTHER = 'household-2';

	async function entryOfAnotherHousehold() {
		db.insert(schema.household).values({ id: OTHER, name: 'Other' }).run();
		db.insert(schema.user)
			.values({ id: 'u-out', householdId: OTHER, email: 'out@x.test', name: 'Out' })
			.run();
		db.insert(schema.contact)
			.values([
				{
					id: 'out-kid',
					householdId: OTHER,
					createdBy: 'u-out',
					visibility: 'shared',
					displayName: 'Out'
				},
				{
					id: 'out-two',
					householdId: OTHER,
					createdBy: 'u-out',
					visibility: 'shared',
					displayName: 'Two'
				}
			])
			.run();
		const id = await saveJournalEntry(
			deps(),
			{ userId: 'u-out', householdId: OTHER, defaultVisibility: 'shared' },
			{ contactId: 'out-kid', entryDate: '2026-07-11', body: 'theirs #mine', title: 'Theirs' }
		);
		return id;
	}

	const row = (id: string) =>
		db.select().from(schema.journalEntry).where(eq(schema.journalEntry.id, id)).get()!;

	it('updateBody leaves another household’s entry alone', async () => {
		const id = await entryOfAnotherHousehold();
		await createDrizzleJournalRepository(db, ids).updateBody({
			householdId: H,
			id,
			title: 'x',
			body: 'overwritten',
			updatedAt: 9
		});
		expect(row(id)).toMatchObject({ title: 'Theirs', body: 'theirs #mine' });
	});

	it('updateOwn leaves another household’s entry alone, even for its own author id', async () => {
		const id = await entryOfAnotherHousehold();
		const edited = await createDrizzleJournalRepository(db, ids).updateOwn({
			householdId: H,
			authorId: 'u-out',
			id,
			title: 'x',
			body: 'overwritten',
			updatedAt: 9
		});
		expect(edited).toBe(false);
		expect(row(id).body).toBe('theirs #mine');
	});

	it('setSubjectsOwn leaves another household’s entry alone', async () => {
		const id = await entryOfAnotherHousehold();
		const held = await createDrizzleJournalRepository(db, ids).setSubjectsOwn({
			householdId: H,
			authorId: 'u-out',
			id,
			subjectIds: ['out-two'],
			updatedAt: 9
		});
		expect(held).toBeNull();
		expect(row(id)).toMatchObject({ contactId: 'out-kid', updatedAt: expect.any(Number) });
		expect(row(id).updatedAt).not.toBe(9);
	});

	it('replaceMentions leaves another household’s mentions alone', async () => {
		const id = await entryOfAnotherHousehold();
		const repo = createDrizzleJournalRepository(db, ids);
		await repo.replaceMentions(OTHER, id, ['out-two']);
		await repo.replaceMentions(H, id, []);
		expect(await repo.listMentionedContactIds(id)).toEqual(['out-two']);
	});

	it('replaceTags leaves another household’s tags alone', async () => {
		const id = await entryOfAnotherHousehold();
		const repo = createDrizzleJournalRepository(db, ids);
		await repo.replaceTags(H, id, ['stolen']);
		const tags = db.select().from(schema.journalEntryTag).all();
		const names = db
			.select()
			.from(schema.entryTag)
			.all()
			.map((t) => t.name);
		expect(tags).toHaveLength(1);
		expect(names).toEqual(['mine']);
	});
});

describe('removing only as long as the entry is as expected', () => {
	it('shows the check what the entry holds, and leaves it when refused', async () => {
		const id = await saveJournalEntry(deps(), author1, {
			contactId: 'kid',
			entryDate: '2026-07-11',
			body: 'first steps'
		});
		const seen: unknown[] = [];
		const answer = await deps().journal.deleteRemovableBy(
			{ id: U1, householdId: H, role: 'member' },
			id,
			null,
			(held) => {
				seen.push(held);
				return false;
			}
		);
		expect(answer).toBe('changed');
		expect(seen).toEqual([{ title: null, body: 'first steps', photos: [], immichAssetIds: [] }]);
		expect(await listJournalForContact(deps(), viewerU1, 'kid')).toHaveLength(1);
	});
});
