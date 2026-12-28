import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { Remover, Viewer } from '../access/visibility';
import type { ActivityOf } from '../domain/activity/activity';
import { lastNamesFacts } from '../../stream/notices';
import type { NewContact } from '../domain/contacts/contacts';
import { DeleteRevealsSurpriseError } from '../domain/contacts/remove-contact';
import * as schema from './schema';
import { createDrizzleContactDirectoryReads } from './contact-directory-reads';
import {
	createDrizzleAddedPersonStore,
	createDrizzleContactRepository
} from './contact-repository';
import { testDb } from '../testing/test-db';

const H1 = 'household-1';
const U1 = 'user-1';
const U2 = 'user-2';
const viewerU1: Viewer = { id: U1, householdId: H1 };
const viewerU2: Viewer = { id: U2, householdId: H1 };
// Deleting is an admin's (docs/dev/02 §2.2): both may, so a case about reach is about reach alone.
const adminU1: Remover = { ...viewerU1, isAdmin: true };
const adminU2: Remover = { ...viewerU2, isAdmin: true };

let db: BunSQLiteDatabase<typeof schema>;
let repo: ReturnType<typeof createDrizzleContactRepository>;

const NOW = 1_700_000_000_000;
function contactInput(over: Partial<NewContact>): NewContact {
	return {
		id: 'c-x',
		householdId: H1,
		createdBy: U1,
		visibility: 'shared',
		displayName: 'X',
		firstName: null,
		lastName: null,
		nickname: null,
		description: null,
		birthDate: null,
		birthDatePrecision: 'full',
		gender: null,
		howWeMet: null,
		metDate: null,
		metPlace: null,
		createdAt: NOW,
		updatedAt: NOW,
		...over
	};
}

beforeEach(() => {
	const { db: freshDb } = testDb();
	db = freshDb;
	db.insert(schema.household).values({ id: H1, name: 'H' }).run();
	db.insert(schema.user)
		.values([
			{ id: U1, householdId: H1, email: 'u1@x.test', name: 'One' },
			{ id: U2, householdId: H1, email: 'u2@x.test', name: 'Two' }
		])
		.run();
	repo = createDrizzleContactRepository(db);
});

describe('createDrizzleContactRepository', () => {
	it('inserts and reads a contact back by id', async () => {
		await repo.insert(
			contactInput({ id: 'c-1', displayName: 'Hans Müller', firstName: 'Hans', lastName: 'Müller' })
		);
		const found = await repo.findByIdVisibleTo(viewerU1, 'c-1');
		expect(found).toMatchObject({
			id: 'c-1',
			displayName: 'Hans Müller',
			firstName: 'Hans',
			createdBy: U1
		});
	});

	it('round-trips the birth date and its precision', async () => {
		await repo.insert(
			contactInput({ id: 'c-born', birthDate: '--03-11', birthDatePrecision: 'month_day' })
		);
		expect(await repo.findByIdVisibleTo(viewerU1, 'c-born')).toMatchObject({
			birthDate: '--03-11',
			birthDatePrecision: 'month_day'
		});
	});

	it('round-trips the gender, and reads a value from before the three as not on record', async () => {
		await repo.insert(contactInput({ id: 'c-diverse', gender: 'diverse' }));
		await repo.insert(contactInput({ id: 'c-older' }));
		db.update(schema.contact)
			.set({ gender: 'genderfluid' })
			.where(eq(schema.contact.id, 'c-older'))
			.run();

		expect((await repo.findByIdVisibleTo(viewerU1, 'c-diverse'))?.gender).toBe('diverse');
		expect((await repo.findByIdVisibleTo(viewerU1, 'c-older'))?.gender).toBeNull();
	});

	it('reads the deceased flag back as a boolean, not SQLite 0/1', async () => {
		await repo.insert(contactInput({ id: 'c-alive' }));
		db.update(schema.contact).set({ isDeceased: 1 }).where(eq(schema.contact.id, 'c-alive')).run();
		const gone = await repo.findByIdVisibleTo(viewerU1, 'c-alive');
		expect(gone?.isDeceased).toBe(true);

		await repo.insert(contactInput({ id: 'c-living' }));
		// The positive control: without it, `toBe(true)` would pass against any truthy mapping.
		expect((await repo.findByIdVisibleTo(viewerU1, 'c-living'))?.isDeceased).toBe(false);
	});

	it('hides another member private contact but shows it to its owner', async () => {
		await repo.insert(
			contactInput({ id: 'c-priv', visibility: 'private', createdBy: U1, displayName: 'Secret' })
		);
		expect(await repo.findByIdVisibleTo(viewerU2, 'c-priv')).toBeNull();
		expect(await repo.findByIdVisibleTo(viewerU1, 'c-priv')).not.toBeNull();
	});
});

describe('editing the hero in place', () => {
	beforeEach(async () => {
		await repo.insert(
			contactInput({ id: 'c-shared', displayName: 'Bea', description: 'was this' })
		);
		await repo.insert(
			contactInput({ id: 'c-priv', visibility: 'private', displayName: 'Private' })
		);
	});

	it('rewords the description, leaving the rest alone', async () => {
		await repo.updateProfile(viewerU1, 'c-shared', {
			description: 'Now says this',
			updatedAt: 999
		});

		const after = await repo.findByIdVisibleTo(viewerU1, 'c-shared');
		expect(after?.displayName).toBe('Bea');
		expect(after?.description).toBe('Now says this');
		expect(after?.visibility).toBe('shared');
		expect(after?.updatedAt).toBe(999);
	});

	it('clears a description when it is written as null', async () => {
		await repo.updateProfile(viewerU1, 'c-shared', { description: null, updatedAt: 1 });

		expect((await repo.findByIdVisibleTo(viewerU1, 'c-shared'))?.description).toBeNull();
	});

	it('touches only the contact it names', async () => {
		const before = await repo.findByIdVisibleTo(viewerU1, 'c-priv');

		await repo.updateProfile(viewerU1, 'c-shared', { description: null, updatedAt: 2 });

		expect(await repo.findByIdVisibleTo(viewerU1, 'c-priv')).toEqual(before!);
	});

	it('keeps a rename made since the description editor read the person (SV-05)', async () => {
		// Another member renames Bea between this member's read and save: the save carries no name, so it cannot put the old one back.
		db.update(schema.contact)
			.set({ displayName: 'Bea Renamed' })
			.where(eq(schema.contact.id, 'c-shared'))
			.run();

		await repo.updateProfile(viewerU1, 'c-shared', { description: 'Now says this', updatedAt: 3 });

		const after = await repo.findByIdVisibleTo(viewerU1, 'c-shared');
		expect(after?.displayName).toBe('Bea Renamed');
		expect(after?.description).toBe('Now says this');
	});
});

describe('setting a gender', () => {
	beforeEach(async () => {
		await repo.insert(contactInput({ id: 'c-rosa', displayName: 'Rosa' }));
		await repo.insert(contactInput({ id: 'c-other', displayName: 'Other' }));
	});

	it('records a gender and stamps the change, then takes it off the record again', async () => {
		await repo.setGender(viewerU1, 'c-rosa', 'female', 500);
		expect(await repo.findByIdVisibleTo(viewerU1, 'c-rosa')).toMatchObject({
			gender: 'female',
			updatedAt: 500
		});

		await repo.setGender(viewerU1, 'c-rosa', null, 600);
		expect(await repo.findByIdVisibleTo(viewerU1, 'c-rosa')).toMatchObject({
			gender: null,
			updatedAt: 600
		});
	});

	it('touches only the contact it names', async () => {
		const before = await repo.findByIdVisibleTo(viewerU1, 'c-other');

		await repo.setGender(viewerU1, 'c-rosa', 'male', 2);

		expect((await repo.findByIdVisibleTo(viewerU1, 'c-rosa'))?.gender).toBe('male');
		expect(await repo.findByIdVisibleTo(viewerU1, 'c-other')).toEqual(before!);
	});
});

describe('setting a job', () => {
	beforeEach(async () => {
		await repo.insert(contactInput({ id: 'c-anna', displayName: 'Anna Keller' }));
		await repo.insert(contactInput({ id: 'c-other', displayName: 'Other' }));
	});

	it('records both fields and stamps the change, then takes them off the record again', async () => {
		await repo.setJob(
			viewerU1,
			'c-anna',
			{ jobTitle: 'Teacher', company: 'Primarschule Muri' },
			500
		);
		expect(await repo.findByIdVisibleTo(viewerU1, 'c-anna')).toMatchObject({
			jobTitle: 'Teacher',
			company: 'Primarschule Muri',
			updatedAt: 500
		});

		await repo.setJob(viewerU1, 'c-anna', { jobTitle: null, company: null }, 600);
		expect(await repo.findByIdVisibleTo(viewerU1, 'c-anna')).toMatchObject({
			jobTitle: null,
			company: null,
			updatedAt: 600
		});
	});

	it('lists the job with the person, so the directory can show it and find by it', async () => {
		await repo.setJob(
			viewerU1,
			'c-anna',
			{ jobTitle: 'Teacher', company: 'Primarschule Muri' },
			500
		);

		const listed = await createDrizzleContactDirectoryReads(db).listVisibleTo(viewerU1);

		expect(listed.find((c) => c.id === 'c-anna')).toMatchObject({
			jobTitle: 'Teacher',
			company: 'Primarschule Muri'
		});
		expect(listed.find((c) => c.id === 'c-other')).toMatchObject({ jobTitle: null, company: null });
	});

	it('touches only the contact it names', async () => {
		const before = await repo.findByIdVisibleTo(viewerU1, 'c-other');

		await repo.setJob(viewerU1, 'c-anna', { jobTitle: 'Teacher', company: null }, 2);

		expect((await repo.findByIdVisibleTo(viewerU1, 'c-anna'))?.jobTitle).toBe('Teacher');
		expect(await repo.findByIdVisibleTo(viewerU1, 'c-other')).toEqual(before!);
	});
});

describe('a death', () => {
	it('is read back with its day, without one, and taken off again', async () => {
		await repo.insert(contactInput({ id: 'c-rosa', displayName: 'Rosa' }));
		const rosa = async () => {
			const found = await repo.findByIdVisibleTo(viewerU1, 'c-rosa');
			return [found?.isDeceased, found?.deathDate];
		};
		expect(await rosa()).toEqual([false, null]);
		await repo.setDeath(viewerU1, 'c-rosa', { isDeceased: true, deathDate: '2026-12-18' }, 5);
		expect(await rosa()).toEqual([true, '2026-12-18']);
		await repo.setDeath(viewerU1, 'c-rosa', { isDeceased: true, deathDate: null }, 6);
		expect(await rosa()).toEqual([true, null]);
		await repo.setDeath(viewerU1, 'c-rosa', { isDeceased: false, deathDate: null }, 7);
		expect(await rosa()).toEqual([false, null]);
	});
});

describe('archiving', () => {
	beforeEach(async () => {
		await repo.insert(contactInput({ id: 'c-old', displayName: 'Old Neighbour' }));
		await repo.insert(contactInput({ id: 'c-here', displayName: 'Still Here' }));
	});

	it('stamps and clears archived_at, and reads it back', async () => {
		expect((await repo.findByIdVisibleTo(viewerU1, 'c-old'))?.archivedAt).toBeNull();

		await repo.setArchived(viewerU1, 'c-old', 1_700_000_000_000);
		expect((await repo.findByIdVisibleTo(viewerU1, 'c-old'))?.archivedAt).toBe(1_700_000_000_000);

		await repo.setArchived(viewerU1, 'c-old', null);
		expect((await repo.findByIdVisibleTo(viewerU1, 'c-old'))?.archivedAt).toBeNull();
	});

	it('leaves every other contact where they were', async () => {
		const before = await repo.findByIdVisibleTo(viewerU1, 'c-here');

		await repo.setArchived(viewerU1, 'c-old', 1_700_000_000_000);

		expect(await repo.findByIdVisibleTo(viewerU1, 'c-here')).toEqual(before!);
	});

	// An archived contact still opens: the page is where they are brought back from.
	it('still finds an archived contact by id', async () => {
		await repo.setArchived(viewerU1, 'c-old', 1_700_000_000_000);

		expect((await repo.findByIdVisibleTo(viewerU1, 'c-old'))?.displayName).toBe('Old Neighbour');
	});
});

// Every write asks visibility again in its own statement (docs/dev/03 §3.7): a person made private after the read is not written.
describe('a write to a person the writer cannot see (SV-06)', () => {
	const renamed: ActivityOf<'contact.renamed'> = {
		id: 'log-1',
		householdId: H1,
		actorId: U2,
		createdAt: NOW + 1,
		event: {
			kind: 'contact.renamed',
			contactId: 'c-shared',
			from: 'Bea',
			to: 'Bea Brunner',
			visibility: 'shared'
		}
	};
	const brunner = (id: string, displayName: string) => ({
		id,
		displayName,
		firstName: null,
		lastName: 'Brunner',
		nickname: null,
		formerName: null,
		updatedAt: NOW + 1
	});

	// The raw row: *no last name* is a column the domain's `Contact` does not carry.
	const privateRow = () =>
		db.select().from(schema.contact).where(eq(schema.contact.id, 'c-priv')).get();
	let before: ReturnType<typeof privateRow>;
	beforeEach(async () => {
		await repo.insert(contactInput({ id: 'c-shared', displayName: 'Bea' }));
		await repo.insert(
			contactInput({ id: 'c-priv', visibility: 'private', displayName: 'Private' })
		);
		before = privateRow();
	});

	const writes: [string, (viewer: Viewer) => Promise<boolean>][] = [
		['a description', (v) => repo.updateProfile(v, 'c-priv', { description: 'x', updatedAt: 9 })],
		['a gender', (v) => repo.setGender(v, 'c-priv', 'female', 9)],
		['a job', (v) => repo.setJob(v, 'c-priv', { jobTitle: 'Teacher', company: null }, 9)],
		['a death', (v) => repo.setDeath(v, 'c-priv', { isDeceased: true, deathDate: null }, 9)],
		['an archive stamp', (v) => repo.setArchived(v, 'c-priv', 9)],
		['no last name', (v) => repo.markWithoutLastName(v, 'c-priv', 9)],
		['a name', (v) => repo.writeNames(v, [brunner('c-priv', 'Private Brunner')], null)]
	];

	for (const [what, write] of writes) {
		it(`leaves ${what} unwritten and says so`, async () => {
			expect(await write(viewerU2)).toBe(false);
			expect(privateRow()).toEqual(before);
		});

		it(`writes ${what} for the member who sees the person`, async () => {
			expect(await write(viewerU1)).toBe(true);
			expect(privateRow()).not.toEqual(before);
		});
	}

	it('writes nothing of a name batch with one person out of reach, not even its log line', async () => {
		const written = await repo.writeNames(
			viewerU2,
			[brunner('c-shared', 'Bea Brunner'), brunner('c-priv', 'Private Brunner')],
			renamed
		);

		expect(written).toBe(false);
		expect((await repo.findByIdVisibleTo(viewerU1, 'c-shared'))?.displayName).toBe('Bea');
		expect(db.select().from(schema.activityLog).all()).toEqual([]);
	});
});

describe('deleting a contact', () => {
	const audit = (
		over: Partial<ActivityOf<'contact.deleted'>['event']> = {}
	): ActivityOf<'contact.deleted'> => ({
		id: 'log-1',
		householdId: H1,
		actorId: U1,
		createdAt: 1_700_000_000_000,
		event: {
			kind: 'contact.deleted',
			contactId: 'c-gone',
			displayName: 'Gone Person',
			visibility: 'shared',
			...over
		}
	});

	beforeEach(async () => {
		await repo.insert(contactInput({ id: 'c-gone', displayName: 'Gone Person' }));
		await repo.insert(contactInput({ id: 'c-stays', displayName: 'Stays Here' }));
		db.insert(schema.note)
			.values({
				id: 'n-1',
				contactId: 'c-gone',
				createdBy: U1,
				visibility: 'shared',
				body: 'a note'
			})
			.run();
		db.insert(schema.journalEntry)
			.values({
				id: 'j-1',
				contactId: 'c-gone',
				subjectKey: 'c-gone',
				createdBy: U1,
				visibility: 'shared',
				entryDate: '2025-01-01',
				body: 'an entry'
			})
			.run();
		db.insert(schema.photo)
			.values([
				{
					id: 'p-gallery',
					householdId: H1,
					contactId: 'c-gone',
					createdBy: U1,
					filePath: 'g.jpg',
					thumbPath: 'g-t.jpg',
					mime: 'image/jpeg'
				},
				{
					id: 'p-journal',
					householdId: H1,
					journalEntryId: 'j-1',
					createdBy: U1,
					filePath: 'j.jpg',
					thumbPath: 'j-t.jpg',
					mime: 'image/jpeg'
				},
				{
					id: 'p-other',
					householdId: H1,
					contactId: 'c-stays',
					createdBy: U1,
					filePath: 'o.jpg',
					thumbPath: 'o-t.jpg',
					mime: 'image/jpeg'
				}
			])
			.run();
	});

	it('takes everything that hung off them, and nobody else', async () => {
		expect(await repo.deleteDeletableBy(adminU1, 'c-gone', audit())).not.toBeNull();

		expect(await repo.findByIdVisibleTo(viewerU1, 'c-gone')).toBeNull();
		expect(db.select().from(schema.note).all()).toHaveLength(0);
		expect(db.select().from(schema.journalEntry).all()).toHaveLength(0);
		// positive control: the other person and their photo are untouched.
		expect((await repo.findByIdVisibleTo(viewerU1, 'c-stays'))?.displayName).toBe('Stays Here');
		expect(
			db
				.select()
				.from(schema.photo)
				.all()
				.map((p) => p.id)
		).toEqual(['p-other']);
	});

	it('keeps the name of a giver on what they gave (§2.25.12)', async () => {
		db.insert(schema.gift)
			.values({
				id: 'g-1',
				contactId: 'c-stays',
				createdBy: U1,
				state: 'given',
				title: 'Candle',
				givenOn: '2025-12-24',
				giverContactId: 'c-gone'
			})
			.run();

		expect(await repo.deleteDeletableBy(adminU1, 'c-gone', audit())).not.toBeNull();

		expect(db.select().from(schema.gift).all()).toMatchObject([
			{ id: 'g-1', giverContactId: null, giverLeftName: 'Gone Person' }
		]);
	});

	it('keeps the name of a giver beside the first, too', async () => {
		db.insert(schema.gift)
			.values({
				id: 'g-1',
				contactId: 'c-stays',
				createdBy: U1,
				state: 'given',
				title: 'Candle',
				givenOn: '2025-12-24'
			})
			.run();
		db.insert(schema.giftCoGiver)
			.values([
				{ giftId: 'g-1', position: 0, contactId: 'c-gone' },
				{ giftId: 'g-1', position: 1, contactId: 'c-stays' }
			])
			.run();

		expect(await repo.deleteDeletableBy(adminU1, 'c-gone', audit())).not.toBeNull();

		expect(db.select().from(schema.giftCoGiver).orderBy(schema.giftCoGiver.position).all()).toEqual(
			[
				{ giftId: 'g-1', position: 0, contactId: null, leftName: 'Gone Person' },
				{ giftId: 'g-1', position: 1, contactId: 'c-stays', leftName: null }
			]
		);
	});

	it('hands back the bytes of their gallery *and* their journal photos', async () => {
		// The journal entry cascades with the contact, so its photo would leave orphaned bytes if only the gallery were collected.
		const files = await repo.deleteDeletableBy(adminU1, 'c-gone', audit());

		expect(files?.map((f) => f.filePath).sort()).toEqual(['g.jpg', 'j.jpg']);
		expect(files?.map((f) => f.thumbPath).sort()).toEqual(['g-t.jpg', 'j-t.jpg']);
	});

	it('deletes someone who is wearing one of their own photos', async () => {
		// The photos go before the contact, so this breaks first: `contact.avatar_photo_id` still points at the row being deleted.
		db.update(schema.contact)
			.set({ avatarPhotoId: 'p-gallery' })
			.where(eq(schema.contact.id, 'c-gone'))
			.run();

		expect(await repo.deleteDeletableBy(adminU1, 'c-gone', audit())).not.toBeNull();
		expect(await repo.findByIdVisibleTo(viewerU1, 'c-gone')).toBeNull();
	});

	it('lets go of the member who said they are this person, and only them', async () => {
		db.update(schema.user).set({ selfContactId: 'c-gone' }).where(eq(schema.user.id, U1)).run();
		db.update(schema.user).set({ selfContactId: 'c-stays' }).where(eq(schema.user.id, U2)).run();

		expect(await repo.deleteDeletableBy(adminU1, 'c-gone', audit())).not.toBeNull();

		const byUser = new Map(
			db
				.select()
				.from(schema.user)
				.all()
				.map((u) => [u.id, u.selfContactId])
		);
		expect(byUser.get(U1)).toBeNull();
		// positive control: the member pointing at somebody else still does.
		expect(byUser.get(U2)).toBe('c-stays');
	});

	it('writes the log entry that outlives the row', async () => {
		await repo.deleteDeletableBy(adminU1, 'c-gone', audit());

		const logged = db.select().from(schema.activityLog).all();
		expect(logged).toHaveLength(1);
		expect(logged[0]).toMatchObject({
			action: 'delete',
			entityType: 'contact',
			entityId: 'c-gone',
			summary: 'removed Gone Person',
			visibility: 'shared'
		});
	});

	it('deletes nothing, and logs nothing, for a contact the viewer may not see', async () => {
		await repo.insert(
			contactInput({ id: 'c-theirs', visibility: 'private', createdBy: U2, displayName: 'Theirs' })
		);

		expect(
			await repo.deleteDeletableBy(adminU1, 'c-theirs', audit({ contactId: 'c-theirs' }))
		).toBeNull();
		expect((await repo.findByIdVisibleTo(viewerU2, 'c-theirs'))?.displayName).toBe('Theirs');
		expect(db.select().from(schema.activityLog).all()).toHaveLength(0);

		// positive control: their owner can delete them, and that does write a log row.
		expect(
			await repo.deleteDeletableBy(adminU2, 'c-theirs', audit({ contactId: 'c-theirs' }))
		).not.toBeNull();
		expect(db.select().from(schema.activityLog).all()).toHaveLength(1);
	});

	it('deletes nothing for a member, not even a contact they made themselves', async () => {
		const member: Remover = { ...viewerU1, isAdmin: false };

		expect(await repo.deleteDeletableBy(member, 'c-gone', audit())).toBeNull();
		expect((await repo.findByIdVisibleTo(viewerU1, 'c-gone'))?.displayName).toBe('Gone Person');
		expect(db.select().from(schema.activityLog).all()).toHaveLength(0);

		// positive control: the same contact, deleted by an admin.
		expect(await repo.deleteDeletableBy(adminU1, 'c-gone', audit())).not.toBeNull();
	});
});

// Reads that answer for a handful of people or with one number, instead of the page reading the whole household (docs/dev/04 §4.8).
describe('writeNames', () => {
	const write = (id: string, lastName: string) => ({
		id,
		displayName: `Lea ${lastName}`,
		firstName: 'Lea',
		lastName,
		nickname: null,
		formerName: null,
		updatedAt: NOW + 1
	});

	it('writes every name of a batch and its log entry together', async () => {
		await repo.insert(contactInput({ id: 'lea', displayName: 'Lea', firstName: 'Lea' }));
		await repo.insert(contactInput({ id: 'max', displayName: 'Max', firstName: 'Max' }));
		const audit: ActivityOf<'lastNames.given'> = {
			id: 'log-1',
			householdId: H1,
			actorId: U1,
			createdAt: NOW + 1,
			event: {
				kind: 'lastNames.given',
				firstContactId: 'lea',
				lastNames: 'Brunner',
				count: 2,
				visibility: 'shared'
			}
		};

		await repo.writeNames(
			viewerU1,
			[
				write('lea', 'Brunner'),
				{ ...write('max', 'Brunner'), firstName: 'Max', displayName: 'Max Brunner' }
			],
			audit
		);

		expect((await repo.findByIdVisibleTo(viewerU1, 'lea'))?.displayName).toBe('Lea Brunner');
		expect((await repo.findByIdVisibleTo(viewerU1, 'max'))?.lastName).toBe('Brunner');
		expect(
			db
				.select()
				.from(schema.activityLog)
				.all()
				.map((row) => row.summary)
		).toEqual([lastNamesFacts('Brunner', 2)]);
	});

	it('keeps a former name it is given', async () => {
		await repo.insert(
			contactInput({ id: 'lea', displayName: 'Lea Meier', firstName: 'Lea', lastName: 'Meier' })
		);

		await repo.writeNames(viewerU1, [{ ...write('lea', 'Brunner'), formerName: 'Meier' }], null);

		expect(await repo.findByIdVisibleTo(viewerU1, 'lea')).toMatchObject({
			lastName: 'Brunner',
			formerName: 'Meier'
		});
		expect(db.select().from(schema.activityLog).all()).toEqual([]);
	});
});

// The owner's case (docs/dev/02 §2.2, ADR-106): Franziska, first name only, given Widmer by a batch must read "Franziska Widmer".
describe('a batch over a first name alone', () => {
	it('makes the shown name again from the new parts', async () => {
		const { setLastNames } = await import('../domain/contacts/last-names');
		await repo.insert(
			contactInput({ id: 'franziska', displayName: 'Franziska', firstName: 'Franziska' })
		);
		const deps = {
			names: repo,
			clock: { now: () => NOW + 5 },
			ids: { next: () => 'log-franziska' }
		};

		const written = await setLastNames(
			deps,
			viewerU1,
			[{ contactId: 'franziska', lastName: 'Widmer', replace: false }],
			'de'
		);

		expect(written).toBe(1);
		expect(await repo.findByIdVisibleTo(viewerU1, 'franziska')).toMatchObject({
			displayName: 'Franziska Widmer',
			firstName: 'Franziska',
			lastName: 'Widmer'
		});
	});
});

describe('taking back a person a change set added', () => {
	const added = () => createDrizzleAddedPersonStore(db);
	const there = async (id: string) => (await repo.findByIdVisibleTo(viewerU1, id)) !== null;

	beforeEach(async () => {
		await repo.insert(contactInput({ id: 'new' }));
		await repo.insert(contactInput({ id: 'other' }));
	});

	it('deletes the viewer’s own person nothing hangs on', async () => {
		expect(await added().deleteUntouched(viewerU1, 'new')).toBe(true);
		expect(await there('new')).toBe(false);
		expect(await there('other')).toBe(true);
	});

	it('leaves somebody another member added', async () => {
		expect(await added().deleteUntouched(viewerU2, 'new')).toBe(false);
		expect(await there('new')).toBe(true);
	});

	it('leaves a person any table still points at', async () => {
		db.insert(schema.gift)
			.values({
				...{ id: 'g1', householdId: H1, createdBy: U1, state: 'idea', title: 'Kite' },
				...{ contactId: 'other', giverContactId: 'new', createdAt: NOW, updatedAt: NOW }
			})
			.run();
		expect(await added().deleteUntouched(viewerU1, 'new')).toBe(false);
		expect(await there('new')).toBe(true);
	});

	it('leaves the person a member said they are', async () => {
		db.update(schema.user).set({ selfContactId: 'new' }).where(eq(schema.user.id, U2)).run();
		expect(await added().deleteUntouched(viewerU1, 'new')).toBe(false);
		expect(await there('new')).toBe(true);
	});
});

describe('deleting a member’s own person in a surprise (§2.25.11)', () => {
	const gifts = () => db.select().from(schema.gift).all();
	let logged = 0;
	const audit = (): ActivityOf<'contact.deleted'> => ({
		id: `log-${++logged}`,
		householdId: H1,
		actorId: U1,
		createdAt: 1_700_000_000_000,
		event: {
			kind: 'contact.deleted',
			contactId: 'c-mia',
			displayName: 'Mia',
			visibility: 'shared'
		}
	});

	beforeEach(async () => {
		for (const id of ['c-mia', 'c-emma']) await repo.insert(contactInput({ id }));
		db.update(schema.user).set({ selfContactId: 'c-mia' }).where(eq(schema.user.id, U2)).run();
		db.insert(schema.giftGroup)
			.values({ id: 'gg', householdId: H1, createdBy: U1, title: 'Puzzle' })
			.run();
		db.insert(schema.gift)
			.values(
				['c-mia', 'c-emma'].map((contactId) => ({
					id: `g-${contactId}`,
					contactId,
					createdBy: U1,
					state: 'idea' as const,
					title: 'Puzzle',
					groupId: 'gg',
					hiddenFromRecipient: 1
				}))
			)
			.run();
	});

	it('is refused, with nothing deleted', async () => {
		await expect(repo.deleteDeletableBy(adminU1, 'c-mia', audit())).rejects.toBeInstanceOf(
			DeleteRevealsSurpriseError
		);
		expect(gifts()).toHaveLength(2);
	});

	it('goes through once the member is removed from the household', async () => {
		db.update(schema.user).set({ removedAt: 1 }).where(eq(schema.user.id, U2)).run();
		expect(await repo.deleteDeletableBy(adminU1, 'c-mia', audit())).not.toBeNull();
		expect(gifts().map((g) => g.id)).toEqual(['g-c-emma']);
	});

	it('goes through for the other person, and then for the member’s', async () => {
		expect(await repo.deleteDeletableBy(adminU1, 'c-emma', audit())).not.toBeNull();
		expect(await repo.deleteDeletableBy(adminU1, 'c-mia', audit())).not.toBeNull();
		expect(gifts()).toEqual([]);
	});
});
