import { beforeEach, describe, expect, it } from 'bun:test';
import { type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { count, eq } from 'drizzle-orm';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';
import type { SourceExport } from '../domain/import/monica/monica-export';
import { englishWording } from '../domain/import/monica/wording.fixture';
import { planMonicaImport, type ImportPlan } from '../domain/import/monica/plan';
import { createDrizzleImportRepository } from './import-repository';
import { BUILT_IN_RELATIONSHIP_TYPES } from '../domain/relationships/built-in-types';
import * as schema from './schema';
import { seedRelationshipTypes } from './seed';
import { testDb } from '../testing/test-db';

// A plan lands in one transaction, re-applying writes nothing, a tag is reused by name and a failed plan leaves no rows (docs/dev/02 §2.16).

const H = 'household-1';
const U1 = 'user-1';
const NOW = 1_700_000_000_000;

let db: BunSQLiteDatabase<typeof schema>;
let repo: ReturnType<typeof createDrizzleImportRepository>;

function fixture(): SourceExport {
	const contact = (
		id: number,
		first: string,
		extra: Partial<SourceExport['contacts'][0]> = {}
	) => ({
		id,
		firstName: first,
		middleName: null,
		lastName: 'Test',
		nickname: null,
		genderId: null,
		description: null,
		isPartial: false,
		isDead: false,
		deceasedSpecialDateId: null,
		birthdaySpecialDateId: null,
		firstMetSpecialDateId: null,
		firstMetThroughContactId: null,
		firstMetWhere: null,
		firstMetAdditionalInfo: null,
		job: null,
		company: null,
		avatarSource: 'default',
		avatarPhotoId: null,
		deletedAt: null,
		createdAt: null,
		...extra
	});
	return {
		source: 'sql',
		contacts: [
			contact(1, 'Ada', { job: 'Engineer', birthdaySpecialDateId: 5 }),
			contact(2, 'Bo'),
			contact(3, 'Cy')
		],
		genders: [],
		specialDates: [
			{ id: 5, contactId: 1, isAgeBased: true, isYearUnknown: false, date: '2016-01-01' }
		],
		relationshipTypes: [
			{ id: 8, name: 'parent', nameReverse: 'child' },
			{ id: 9, name: 'child', nameReverse: 'parent' },
			{ id: 15, name: 'bestfriend', nameReverse: 'bestfriend' }
		],
		relationships: [
			{ id: 1, typeId: 8, contactIs: 1, ofContact: 2, createdAt: null },
			{ id: 2, typeId: 9, contactIs: 2, ofContact: 1, createdAt: null },
			{ id: 3, typeId: 15, contactIs: 2, ofContact: 3, createdAt: null },
			{ id: 4, typeId: 15, contactIs: 3, ofContact: 2, createdAt: null }
		],
		contactFieldTypes: [{ id: 1, name: 'Email', type: 'email', protocol: 'mailto:' }],
		contactFields: [{ id: 1, contactId: 1, typeId: 1, data: 'ada@x.test', createdAt: null }],
		addresses: [],
		notes: [{ id: 1, contactId: 1, body: 'hello', isFavorited: true, createdAt: null }],
		activities: [
			{
				id: 1,
				summary: 'Lunch',
				description: null,
				happenedAt: '2024-01-02',
				typeKey: null,
				contactIds: [1, 2],
				createdAt: null
			}
		],
		tags: [{ id: 1, name: 'Tennis', contactIds: [1, 2] }],
		photos: [],
		gifts: [
			{
				id: 1,
				contactId: 2,
				name: 'Teapot',
				comment: null,
				url: null,
				status: 'offered',
				date: '2023-10-12'
			}
		],
		tasks: [
			{
				id: 1,
				contactId: 3,
				title: 'Return the book',
				description: null,
				completed: true,
				completedAt: '2024-05-06 22:30:00',
				createdAt: null,
				updatedAt: null
			}
		],
		lifeEvents: [],
		pets: [],
		journalEntries: [],
		userCount: 1,
		derivedReminderCount: 0
	};
}

const plan = (): ImportPlan =>
	planMonicaImport(fixture(), {
		householdId: H,
		userId: U1,
		visibility: 'shared',
		now: NOW,
		wording: englishWording,
		locale: 'en'
	});

beforeEach(() => {
	const { db: freshDb } = testDb();
	db = freshDb;
	seedRelationshipTypes(db);
	db.insert(schema.household).values({ id: H, name: 'H' }).run();
	db.insert(schema.user).values({ id: U1, householdId: H, email: 'u1@x.test', name: 'One' }).run();
	repo = createDrizzleImportRepository(db);
});

const rows = (table: SQLiteTable) => db.select({ n: count() }).from(table).get()!.n;

describe('import repository', () => {
	it('writes the whole plan and reports what it inserted', async () => {
		const outcome = await repo.applyPlan(plan());
		expect(outcome.inserted).toEqual({
			contacts: 3,
			relationships: 2,
			relationshipTypes: 1,
			contactFields: 1,
			notes: 1,
			gifts: 1,
			todos: 1,
			interactions: 1,
			tags: 1,
			photos: 0
		});
		const ada = db
			.select()
			.from(schema.contact)
			.where(eq(schema.contact.id, 'monica:contact:1'))
			.get()!;
		expect(ada).toMatchObject({
			displayName: 'Ada Test',
			jobTitle: 'Engineer',
			birthDate: null,
			birthDatePrecision: 'full',
			birthYearEstimate: '2016'
		});
		expect(rows(schema.interactionParticipant)).toBe(1);
		expect(rows(schema.contactTag)).toBe(2);
		expect(
			db
				.select()
				.from(schema.relationshipType)
				.where(eq(schema.relationshipType.id, 'monica:reltype:best_friend'))
				.get()
		).toMatchObject({
			householdId: H,
			forwardLabel: 'Best friend of',
			symmetric: 1
		});
	});

	it('reuses the household tag spelled in another case, umlauts included', async () => {
		db.insert(schema.tag).values({ id: 't-austria', householdId: H, name: 'Österreich' }).run();
		const planned = plan();
		planned.tags = planned.tags.map((t) => ({ ...t, name: 'österreich' }));

		const outcome = await repo.applyPlan(planned);

		expect(outcome.inserted.tags).toBe(0);
		expect(db.select({ id: schema.tag.id }).from(schema.tag).all()).toEqual([{ id: 't-austria' }]);
		expect(
			db
				.select({ tagId: schema.contactTag.tagId })
				.from(schema.contactTag)
				.all()
				.map((l) => l.tagId)
		).toEqual(['t-austria', 't-austria']);
	});

	it('makes one tag of two in a plan that differ only in case', async () => {
		const planned = plan();
		const [tennis] = planned.tags;
		planned.tags = [
			{ ...tennis!, name: 'Ärzte' },
			{ ...tennis!, id: 'second', name: 'ärzte' }
		];
		planned.contactTags = [
			{ contactId: 'monica:contact:1', tagId: tennis!.id },
			{ contactId: 'monica:contact:1', tagId: 'second' },
			{ contactId: 'monica:contact:2', tagId: 'second' }
		];

		const outcome = await repo.applyPlan(planned);

		expect(outcome.inserted.tags).toBe(1);
		expect(db.select({ name: schema.tag.name }).from(schema.tag).all()).toEqual([
			{ name: 'Ärzte' }
		]);
		expect(rows(schema.contactTag)).toBe(2);
	});

	it('applying the same plan again inserts nothing new', async () => {
		await repo.applyPlan(plan());
		const again = await repo.applyPlan(plan());
		expect(again.inserted).toEqual({
			contacts: 0,
			relationships: 0,
			relationshipTypes: 0,
			contactFields: 0,
			notes: 0,
			gifts: 0,
			todos: 0,
			interactions: 0,
			tags: 0,
			photos: 0
		});
		expect(rows(schema.contact)).toBe(3);
		expect(rows(schema.interactionParticipant)).toBe(1);
		expect(rows(schema.todo)).toBe(1);
	});

	it('writes a completed Monica task as a to-do done on its day', async () => {
		await repo.applyPlan(plan());
		expect(db.select().from(schema.todo).all()).toMatchObject([
			{
				id: 'monica:task:1',
				contactId: 'monica:contact:3',
				title: 'Return the book',
				doneOn: '2024-05-06',
				doneBy: U1
			}
		]);
	});

	it('writes a Monica gift as a gift record under the id its note had', async () => {
		await repo.applyPlan(plan());
		expect(db.select().from(schema.gift).all()).toMatchObject([
			{ id: 'monica:gift:1', contactId: 'monica:contact:2', state: 'given', title: 'Teapot' }
		]);
	});

	it('writes no gift where an earlier import’s gift note was kept because someone wrote in it', async () => {
		await repo.applyPlan(plan());
		db.delete(schema.gift).run();
		db.insert(schema.note)
			.values({
				id: 'monica:gift:1',
				contactId: 'monica:contact:2',
				createdBy: U1,
				body: '🎁 **Teapot** — offered, 12 October 2023\n\nShe loved it',
				createdAt: NOW,
				updatedAt: NOW + 1
			})
			.run();

		const again = await repo.applyPlan(plan());

		expect(again.inserted.gifts).toBe(0);
		expect(rows(schema.gift)).toBe(0);
		expect(rows(schema.note)).toBe(2);
	});

	it('reuses a tag that already exists under the same name instead of duplicating it', async () => {
		db.insert(schema.tag)
			.values({ id: 'existing-tennis', householdId: H, name: 'Tennis', color: 'peach' })
			.run();
		const outcome = await repo.applyPlan(plan());
		expect(outcome.inserted.tags).toBe(0);
		expect(rows(schema.tag)).toBe(1);
		const links = db.select().from(schema.contactTag).all();
		expect(links.every((l) => l.tagId === 'existing-tennis')).toBe(true);
		expect(links).toHaveLength(2);
	});

	it('leaves nothing behind when the plan cannot be written', async () => {
		const broken = plan();
		broken.relationships.push({
			...broken.relationships[0]!,
			id: 'monica:relationship:999',
			toContactId: 'monica:contact:404'
		});
		await expect(repo.applyPlan(broken)).rejects.toThrow();
		expect(rows(schema.contact)).toBe(0);
		expect(rows(schema.relationshipType)).toBe(BUILT_IN_RELATIONSHIP_TYPES.length);
	});
});
