import { beforeEach, describe, expect, it } from 'bun:test';
import { asc, eq, inArray } from 'drizzle-orm';
import { type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { ActivityWording } from '../domain/activity/activity';
import { importViaApi, type ApiImportDeps } from '../domain/import/api/api-import';
import type { ApiImportDocument, ApiNewPerson } from '../domain/import/api/document';
import { readImportHomes } from './api-import-homes-read';
import { createDrizzleApiImportRepository } from './api-import-repository';
import * as schema from './schema';
import { seedRelationshipTypes } from './seed';
import { testDb } from '../testing/test-db';

// A home made of somebody's address, its residents and the own lines that give way land in the same transaction as the rest, once however often it is sent.

const H = 'household-1';
const U1 = 'user-1';
const NOW = 1_700_000_000_000;
const actor = { userId: U1, householdId: H, defaultVisibility: 'shared' as const };
const wording: ActivityWording = {
	restored: () => 'not an import',
	reviewed: () => 'not an API import',
	imported: (_locale, { people, completed }) => `imported ${people}, completed ${completed}`
};

let db: BunSQLiteDatabase<typeof schema>;
let deps: ApiImportDeps;

const viewer = (id: string, householdId: string) => ({ id, householdId });

beforeEach(() => {
	const { db: freshDb } = testDb();
	db = freshDb;
	seedRelationshipTypes(db);
	db.insert(schema.household).values({ id: H, name: 'H' }).run();
	db.insert(schema.user).values({ id: U1, householdId: H, email: 'u1@x.test', name: 'One' }).run();
	db.insert(schema.contact)
		.values({ id: 'c-anna', householdId: H, createdBy: U1, displayName: 'Anna Brunner' })
		.run();
	let seq = 0;
	deps = {
		imports: createDrizzleApiImportRepository(db, wording),
		clock: { now: () => NOW },
		ids: { next: () => `log-${++seq}` }
	};
});

const ownAddress = (id: string, contactId: string, value: string) =>
	db
		.insert(schema.contactField)
		.values({ id, contactId, kind: 'address', label: 'Home', value, meta: '{"city":"Bern"}' })
		.run();

const child = (ref: string, over: Partial<ApiNewPerson> = {}): ApiNewPerson => ({
	ref,
	displayName: null,
	firstName: ref,
	lastName: 'Brunner',
	nickname: null,
	description: null,
	birthDate: null,
	fields: [],
	home: { with: 'anna' },
	...over
});

const document = (people: ApiNewPerson[]): ApiImportDocument => ({
	source: 'kg',
	visibility: null,
	people: [{ ref: 'anna', existingId: 'c-anna', fields: [] }, ...people],
	relationships: [],
	circles: []
});

const run = (doc: ApiImportDocument) =>
	importViaApi(deps, actor, doc, { dryRun: false, locale: 'en' });

const homes = () => db.select().from(schema.home).all();
const residents = () =>
	db
		.select({ homeId: schema.homeMember.homeId, contactId: schema.homeMember.contactId })
		.from(schema.homeMember)
		.orderBy(asc(schema.homeMember.contactId))
		.all();
const addressesOf = (contactId: string) =>
	db
		.select({ id: schema.contactField.id })
		.from(schema.contactField)
		.where(eq(schema.contactField.contactId, contactId))
		.all()
		.map((f) => f.id);

describe('homes through the import API', () => {
	it('makes a home of a parent’s address and moves the children in, once', async () => {
		ownAddress('f-anna', 'c-anna', 'Lindenweg 4, 3000 Bern');
		const kids = document([child('tim'), child('mia')]);

		const first = await run(kids);
		expect(first).toMatchObject({ ok: true, added: { people: 2, homes: 1, residents: 3 } });
		expect(homes()).toEqual([
			{
				id: 'api~kg~h~anna',
				householdId: H,
				label: 'Home',
				value: 'Lindenweg 4, 3000 Bern',
				meta: '{"city":"Bern"}',
				createdBy: U1,
				createdAt: NOW,
				updatedAt: NOW
			}
		]);
		expect(residents()).toEqual([
			{ homeId: 'api~kg~h~anna', contactId: 'api~kg~p~mia' },
			{ homeId: 'api~kg~h~anna', contactId: 'api~kg~p~tim' },
			{ homeId: 'api~kg~h~anna', contactId: 'c-anna' }
		]);
		expect(addressesOf('c-anna')).toEqual([]);

		const again = await run(kids);
		expect(again).toMatchObject({
			ok: true,
			added: { people: 0, homes: 0, residents: 0 },
			report: { alreadyThere: { residents: 2 } }
		});
		expect(homes()).toHaveLength(1);
		expect(residents()).toHaveLength(3);
	});

	it('moves someone into the home a parent lives in, their same line giving way', async () => {
		db.insert(schema.home)
			.values({ id: 'h-1', householdId: H, value: 'Lindenweg 4, 3000 Bern', createdBy: U1 })
			.run();
		db.insert(schema.homeMember)
			.values({ homeId: 'h-1', contactId: 'c-anna', createdBy: U1 })
			.run();
		db.insert(schema.contact)
			.values({ id: 'c-tim', householdId: H, createdBy: U1, displayName: 'Tim Brunner' })
			.run();
		ownAddress('f-tim', 'c-tim', 'lindenweg 4 3000 bern');

		const result = await run({
			...document([]),
			people: [
				{ ref: 'anna', existingId: 'c-anna', fields: [] },
				{ ref: 'tim', existingId: 'c-tim', fields: [], home: { with: 'anna' } }
			]
		});
		expect(result).toMatchObject({ ok: true, added: { homes: 0, residents: 1 } });
		expect(residents()).toEqual([
			{ homeId: 'h-1', contactId: 'c-anna' },
			{ homeId: 'h-1', contactId: 'c-tim' }
		]);
		expect(addressesOf('c-tim')).toEqual([]);
	});
});

describe('sending again after someone moved out of the home it made', () => {
	it('keeps the new address of the holder and leaves them out of the old home', async () => {
		ownAddress('f-anna', 'c-anna', 'Lindenweg 4, 3000 Bern');
		const kids = document([child('tim')]);
		await run(kids);
		db.delete(schema.homeMember).where(eq(schema.homeMember.contactId, 'c-anna')).run();
		ownAddress('f-new', 'c-anna', 'Seeweg 2, 3000 Bern');

		const again = await run(kids);
		expect(again).toMatchObject({
			ok: true,
			added: { homes: 0, residents: 0 },
			report: { alreadyThere: { residents: 1 } }
		});
		expect(addressesOf('c-anna')).toEqual(['f-new']);
		expect(residents()).toEqual([{ homeId: 'api~kg~h~anna', contactId: 'api~kg~p~tim' }]);
	});
});

describe('sending again when the holder’s address came with the document', () => {
	const sentAddress = (kids: ApiImportDocument): ApiImportDocument => ({
		...kids,
		people: [
			{
				ref: 'anna',
				existingId: 'c-anna',
				fields: [{ kind: 'address', value: 'Lindenweg 4, 3000 Bern', label: null }]
			},
			...kids.people.slice(1)
		]
	});

	it('does not write the sent address back onto a holder who moved out', async () => {
		const kids = sentAddress(document([child('tim')]));
		await run(kids);
		db.delete(schema.homeMember).where(eq(schema.homeMember.contactId, 'c-anna')).run();
		ownAddress('f-new', 'c-anna', 'Seeweg 2, 3000 Bern');

		const again = await run(kids);
		expect(again).toMatchObject({ ok: true, added: { fields: 0, homes: 0, residents: 0 } });
		expect(addressesOf('c-anna')).toEqual(['f-new']);
	});

	it('does not add the sent address as an own line beside the home the holder lives in', async () => {
		const kids = sentAddress(document([child('tim')]));
		await run(kids);

		const again = await run(kids);
		expect(again).toMatchObject({ ok: true, added: { fields: 0, homes: 0, residents: 0 } });
		expect(addressesOf('c-anna')).toEqual([]);
	});
});

describe('sending again after a housemate moved out', () => {
	const moveOut = (contactId: string) =>
		db.delete(schema.homeMember).where(eq(schema.homeMember.contactId, contactId)).run();
	const line = { kind: 'address' as const, value: 'Lindenweg 4, 3000 Bern', label: null };

	it('does not move back a person the document created', async () => {
		ownAddress('f-anna', 'c-anna', line.value);
		const kids = document([child('tim'), child('mia')]);
		await run(kids);
		moveOut('api~kg~p~tim');

		const again = await run(kids);
		expect(again).toMatchObject({
			ok: true,
			added: { fields: 0, homes: 0, residents: 0 },
			report: { alreadyThere: { residents: 2 } }
		});
		expect(residents().map((r) => r.contactId)).toEqual(['api~kg~p~mia', 'c-anna']);
	});

	it('does not move back a person named by id, nor give them the old line', async () => {
		db.insert(schema.contact)
			.values({ id: 'c-tim', householdId: H, createdBy: U1, displayName: 'Tim Brunner' })
			.run();
		ownAddress('f-anna', 'c-anna', line.value);
		const kids: ApiImportDocument = {
			...document([]),
			people: [
				{ ref: 'anna', existingId: 'c-anna', fields: [] },
				{ ref: 'tim', existingId: 'c-tim', fields: [line], home: { with: 'anna' } }
			]
		};
		await run(kids);
		moveOut('c-tim');

		const again = await run(kids);
		expect(again).toMatchObject({ ok: true, added: { fields: 0, residents: 0 } });
		expect(residents().map((r) => r.contactId)).toEqual(['c-anna']);
		expect(addressesOf('c-tim')).toEqual([]);
	});

	it('does not make the home again once everyone left it', async () => {
		const kids = document([child('tim')]);
		kids.people[0] = { ref: 'anna', existingId: 'c-anna', fields: [line] };
		await run(kids);
		moveOut('c-anna');
		moveOut('api~kg~p~tim');
		expect(homes()).toEqual([]);

		const again = await run(kids);
		expect(again).toMatchObject({ ok: true, added: { fields: 0, homes: 0, residents: 0 } });
		expect(homes()).toEqual([]);
		expect(addressesOf('c-anna')).toEqual([]);
	});
});

describe('the homes an earlier sending made', () => {
	it('are read in the member’s household only', () => {
		db.insert(schema.household).values({ id: 'household-2', name: 'H2' }).run();
		db.insert(schema.user)
			.values({ id: 'user-9', householdId: 'household-2', email: 'u9@x.test', name: 'Nine' })
			.run();
		db.insert(schema.contact)
			.values({ id: 'c-far', householdId: 'household-2', createdBy: 'user-9', displayName: 'Far' })
			.run();
		db.insert(schema.home)
			.values({
				id: 'api~kg~h~anna',
				householdId: 'household-2',
				value: 'Elsewhere 1',
				createdBy: 'user-9'
			})
			.run();
		db.insert(schema.homeMember)
			.values({ homeId: 'api~kg~h~anna', contactId: 'c-far', createdBy: 'user-9' })
			.run();
		const here = readImportHomes(db, viewer(U1, H), [], ['api~kg~h~anna']);
		expect(here.derivedHomes).toEqual(new Map());
		expect(here.hiddenHomeIds).toEqual(['api~kg~h~anna']);
		const there = readImportHomes(db, viewer('user-9', 'household-2'), [], ['api~kg~h~anna']);
		expect(there.derivedHomes).toEqual(new Map([['api~kg~h~anna', 'Elsewhere 1']]));
		expect(there.hiddenHomeIds).toEqual([]);
	});
});

describe('a home an earlier sending made whose members are all private to another member', () => {
	const U2 = 'user-2';
	const other = { userId: U2, householdId: H, defaultVisibility: 'shared' as const };
	const bens: ApiImportDocument = {
		source: 'kg',
		visibility: null,
		people: [{ ref: 'anna', existingId: 'c-ben', fields: [] }, child('mia')],
		relationships: [],
		circles: []
	};
	const sendAsOther = (dryRun: boolean) =>
		importViaApi(deps, other, bens, { dryRun, locale: 'en' });

	beforeEach(async () => {
		db.insert(schema.user)
			.values({ id: U2, householdId: H, email: 'u2@x.test', name: 'Two' })
			.run();
		db.insert(schema.contact)
			.values({ id: 'c-ben', householdId: H, createdBy: U2, displayName: 'Ben Frei' })
			.run();
		ownAddress('f-anna', 'c-anna', 'Lindenweg 4, 3000 Bern');
		await run(document([child('tim')]));
		db.update(schema.contact)
			.set({ visibility: 'private' })
			.where(inArray(schema.contact.id, ['c-anna', 'api~kg~p~tim']))
			.run();
	});

	it('is refused like a taken id and gains no residents', async () => {
		const before = residents();
		for (const dryRun of [true, false]) {
			expect(await sendAsOther(dryRun)).toEqual({
				ok: false,
				problems: [{ code: 'idTaken', path: 'people[1].home.with', ref: 'anna' }]
			});
		}
		expect(residents()).toEqual(before);
		expect(
			db.select().from(schema.contact).where(eq(schema.contact.id, 'api~kg~p~mia')).all()
		).toEqual([]);
	});

	it('takes residents again once one member of it can be seen', async () => {
		db.update(schema.contact)
			.set({ visibility: 'shared' })
			.where(eq(schema.contact.id, 'api~kg~p~tim'))
			.run();
		expect(await sendAsOther(false)).toMatchObject({
			ok: true,
			added: { homes: 0, residents: 1 }
		});
	});
});
