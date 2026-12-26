import { beforeEach, describe, expect, it } from 'bun:test';
import { Database } from 'bun:sqlite';
import { getTableName, is, Table } from 'drizzle-orm';
import { type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import * as schema from './schema';
import {
	EXCLUDED_TABLES,
	EXPORTED_TABLES,
	createDrizzleArchiveRepository
} from './archive-repository';
import { testDb } from '../testing/test-db';

// The export is scoped by household, not `access/` (docs/dev/04 §4.9); the first case holds the table list against the schema so a new table cannot quietly stay out.

/** The tables the schema actually declares, read from Drizzle rather than from a second list. */
function schemaTableNames(): string[] {
	return Object.values(schema)
		.filter((value) => is(value, Table))
		.map((table) => getTableName(table as Table));
}

const H = 'household-1';
const OTHER = 'household-2';
const U = 'user-1';

let db: BunSQLiteDatabase<typeof schema>;
let sqlite: Database;
let repo: ReturnType<typeof createDrizzleArchiveRepository>;

beforeEach(() => {
	({ sqlite, db } = testDb());

	db.insert(schema.household)
		.values([
			{ id: H, name: 'Familie Brunner' },
			{ id: OTHER, name: 'Someone Else' }
		])
		.run();
	db.insert(schema.user)
		.values([
			{
				id: U,
				householdId: H,
				email: 'u@x.test',
				name: 'One',
				passwordHash: 'argon2-secret',
				totpSecret: 'TOTPSECRET'
			},
			{ id: 'user-2', householdId: OTHER, email: 'other@x.test', name: 'Two' }
		])
		.run();
	db.insert(schema.contact)
		.values([
			{
				id: 'c-mine',
				householdId: H,
				createdBy: U,
				visibility: 'shared',
				displayName: 'Hans Brunner'
			},
			{
				id: 'c-private',
				householdId: H,
				createdBy: U,
				visibility: 'private',
				displayName: 'Rosa Brunner'
			},
			{
				id: 'c-theirs',
				householdId: OTHER,
				createdBy: 'user-2',
				visibility: 'shared',
				displayName: 'Not Ours'
			}
		])
		.run();
	repo = createDrizzleArchiveRepository(db, sqlite);
});

describe('the table list', () => {
	it('covers every table in the schema, or names why it does not', () => {
		const inSchema = schemaTableNames().sort();
		const covered = new Set([
			...EXPORTED_TABLES.map((t) => t.table),
			...Object.keys(EXCLUDED_TABLES)
		]);
		expect(inSchema.filter((name) => !covered.has(name))).toEqual([]);
	});

	it('does not name a table the schema does not have', () => {
		const inSchema = new Set<string>(schemaTableNames());
		const named = [...EXPORTED_TABLES.map((t) => t.table), ...Object.keys(EXCLUDED_TABLES)];
		expect(named.filter((name) => !inSchema.has(name))).toEqual([]);
	});

	it('leaves out live logins, API tokens, identity-provider links, pending invites and the Nextcloud sync, and says so', () => {
		// An invitation is a live token with a hash in it, not something a household remembers.
		expect(Object.keys(EXCLUDED_TABLES).sort()).toEqual([
			'api_token',
			'change_proposal',
			'change_set',
			'entry_tag',
			'identity',
			'invitation',
			'journal_entry_tag',
			'nextcloud_card',
			'nextcloud_conflict',
			'nextcloud_sync',
			'session'
		]);
		for (const reason of Object.values(EXCLUDED_TABLES)) expect(reason.length).toBeGreaterThan(20);
	});
});

describe('readHousehold', () => {
	it('reads the household’s own rows and nobody else’s', async () => {
		const snapshot = await repo.readHousehold(H);
		expect(snapshot.householdName).toBe('Familie Brunner');
		expect(snapshot.tables.contact.map((c) => c.id).sort()).toEqual(['c-mine', 'c-private']);
		// Positive control: the other household's person exists and simply is not ours.
		expect(await repo.readHousehold(OTHER).then((s) => s.tables.contact.map((c) => c.id))).toEqual([
			'c-theirs'
		]);
	});

	it('the export holds no change set', async () => {
		db.insert(schema.changeSet)
			.values({ id: 'set1', householdId: H, memberId: U, createdAt: 1, inverse: '[]' })
			.run();
		const snapshot = await repo.readHousehold(H);
		expect(Object.keys(snapshot.tables)).not.toContain('change_set');
		expect(EXCLUDED_TABLES.change_set).toContain('24 hours');
	});

	it('the export holds no change proposal', async () => {
		db.insert(schema.changeProposal)
			.values({
				...{ id: 'p1', householdId: H, memberId: U, createdAt: 1, expiresAt: 2 },
				...{ changes: '[]', items: '{}' }
			})
			.run();
		const snapshot = await repo.readHousehold(H);
		expect(Object.keys(snapshot.tables)).not.toContain('change_proposal');
		expect(EXCLUDED_TABLES.change_proposal).toContain('10 minutes');
	});

	it('reads the Christmas list, the household’s own entries only', async () => {
		db.insert(schema.giftOccasionPerson)
			.values([
				{ householdId: H, occasion: 'christmas', contactId: 'c-mine', onList: 0, updatedAt: 7 },
				{
					householdId: OTHER,
					occasion: 'christmas',
					contactId: 'c-theirs',
					onList: 1,
					updatedAt: 8
				}
			])
			.run();
		expect((await repo.readHousehold(H)).tables.gift_occasion_person).toEqual([
			{ household_id: H, occasion: 'christmas', contact_id: 'c-mine', on_list: 0, updated_at: 7 }
		]);
	});

	it('takes the private records too, because a backup that drops them is not one', async () => {
		const snapshot = await repo.readHousehold(H);
		expect(snapshot.tables.contact.find((c) => c.id === 'c-private')?.visibility).toBe('private');
	});

	it('never carries a password hash or a TOTP secret out of the server', async () => {
		const [member] = (await repo.readHousehold(H)).tables.user;
		// Positive control: the member is there, with the columns an export is meant to carry.
		expect(member).toMatchObject({ id: U, email: 'u@x.test', name: 'One' });
		expect(member).not.toHaveProperty('password_hash');
		expect(member).not.toHaveProperty('totp_secret');
	});

	it('scopes a child table through its parent, not by a column it does not have', async () => {
		db.insert(schema.note)
			.values([
				{ id: 'n-mine', contactId: 'c-mine', createdBy: U, body: 'ours' },
				{ id: 'n-theirs', contactId: 'c-theirs', createdBy: 'user-2', body: 'theirs' }
			])
			.run();
		db.insert(schema.noteMention).values({ noteId: 'n-mine', contactId: 'c-private' }).run();

		const snapshot = await repo.readHousehold(H);
		expect(snapshot.tables.note.map((n) => n.id)).toEqual(['n-mine']);
		expect(snapshot.tables.note_mention).toEqual([{ note_id: 'n-mine', contact_id: 'c-private' }]);
	});

	it('lists both renditions of every photo, once each', async () => {
		db.insert(schema.photo)
			.values([
				{
					id: 'p-1',
					householdId: H,
					contactId: 'c-mine',
					createdBy: U,
					filePath: 'p1.jpg',
					thumbPath: 't1.jpg',
					mime: 'image/jpeg'
				},
				{
					id: 'p-2',
					householdId: H,
					contactId: 'c-mine',
					createdBy: U,
					filePath: 'p2.jpg',
					thumbPath: 't1.jpg',
					viewPath: 'v2.jpg',
					mime: 'image/jpeg'
				},
				{
					id: 'p-x',
					householdId: OTHER,
					contactId: 'c-theirs',
					createdBy: 'user-2',
					filePath: 'x.jpg',
					thumbPath: 'xt.jpg',
					mime: 'image/jpeg'
				}
			])
			.run();

		// The shared thumbnail appears once; the other household's files not at all.
		expect((await repo.readHousehold(H)).mediaPaths.sort()).toEqual([
			'p1.jpg',
			'p2.jpg',
			't1.jpg',
			'v2.jpg'
		]);
	});

	it('gives an empty household an empty snapshot rather than failing', async () => {
		db.delete(schema.contact).where(undefined).run();
		const snapshot = await repo.readHousehold(H);
		expect(snapshot.tables.contact).toEqual([]);
		expect(snapshot.mediaPaths).toEqual([]);
	});
});

describe('recordExport', () => {
	it('writes the trail the household sees in its stream', async () => {
		await repo.recordExport({
			id: 'a-1',
			householdId: H,
			actorId: U,
			createdAt: 1_700_000_000_000,
			event: { kind: 'archive.exported', people: 2 }
		});
		const rows = db.select().from(schema.activityLog).all();
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({
			action: 'export',
			summary: 'exported the household archive (2 people)'
		});
	});
});
