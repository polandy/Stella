import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { Remover } from '../access/visibility';
import type { ActivityOf } from '../domain/activity/activity';
import { mergeProfiles, type MergeableProfile } from '../domain/contacts/merge-profile';
import { relationshipPair } from '../../relationships/endpoints';
import { MergeWouldHideRecordsError } from '../domain/contacts/merge-plan';
import { mergeContacts } from './contact-merge';
import { createDrizzleRelationshipRepository } from './relationship-repository';
import { createDrizzleRelationshipTieReads } from './relationship-tie-reads';
import * as schema from './schema';
import { seedRelationshipTypes } from './seed';
import { testDb } from '../testing/test-db';

// Everything of the record merged away has to arrive at the survivor, and every "survivor already has that" constraint settles without losing what somebody wrote.

const H = 'household-1';
const U1 = 'user-1';
const U2 = 'user-2';
// Merging is an admin's (docs/dev/02 §2.2); both are, so a case about reach is about reach alone.
const viewer: Remover = { id: U1, householdId: H, isAdmin: true };
const viewerU2: Remover = { id: U2, householdId: H, isAdmin: true };

let db: BunSQLiteDatabase<typeof schema>;

const PROFILE: MergeableProfile = {
	firstName: 'Hans',
	lastName: 'Müller',
	nickname: null,
	prefix: null,
	suffix: null,
	formerName: null,
	gender: null,
	pronouns: null,
	description: 'the merged one',
	avatarPhotoId: null,
	birthDate: null,
	birthDatePrecision: 'full',
	isDeceased: false,
	deathDate: null,
	jobTitle: null,
	company: null,
	howWeMet: null,
	metDate: null,
	metPlace: null,
	withoutLastNameAt: null
};

const audit: ActivityOf<'contact.merged'> = {
	id: 'log-1',
	householdId: H,
	actorId: U1,
	createdAt: 1_700_000_000_000,
	event: {
		kind: 'contact.merged',
		keepId: 'keep',
		mergedAwayId: 'dup',
		keep: 'Hans Müller',
		mergedAway: 'Duplicate Hans',
		visibility: 'shared'
	}
};

function seedContact(
	id: string,
	displayName: string,
	visibility: 'shared' | 'private' = 'shared',
	createdBy = U1
) {
	db.insert(schema.contact)
		.values({ id, householdId: H, createdBy, visibility, displayName })
		.run();
}

const merge = (v: Remover = viewer, keepId = 'keep', mergedId = 'dup') =>
	mergeContacts(db, v, { keepId, mergedId, profile: PROFILE, audit, updatedAt: 999 });

beforeEach(() => {
	const { db: freshDb } = testDb();
	db = freshDb;
	seedRelationshipTypes(db);
	db.insert(schema.household).values({ id: H, name: 'H' }).run();
	db.insert(schema.user)
		.values([
			{ id: U1, householdId: H, email: 'u1@x.test', name: 'One' },
			{ id: U2, householdId: H, email: 'u2@x.test', name: 'Two' }
		])
		.run();
	seedContact('keep', 'Hans Müller');
	seedContact('dup', 'Duplicate Hans');
});

describe('what follows the person', () => {
	it("the kept person takes the merged person's Christmas entry", () => {
		db.insert(schema.giftOccasionPerson)
			.values({ householdId: H, occasion: 'christmas', contactId: 'dup', onList: 0, updatedAt: 5 })
			.run();

		expect(merge()).toBe(true);

		expect(db.select().from(schema.giftOccasionPerson).all()).toEqual([
			{ householdId: H, occasion: 'christmas', contactId: 'keep', onList: 0, updatedAt: 5 }
		]);
	});

	it("the kept person's own entry wins", () => {
		db.insert(schema.giftOccasionPerson)
			.values(
				['keep', 'dup'].map((contactId) => ({
					householdId: H,
					occasion: 'christmas' as const,
					contactId,
					onList: contactId === 'keep' ? 1 : 0,
					updatedAt: 5
				}))
			)
			.run();

		expect(merge()).toBe(true);

		expect(db.select().from(schema.giftOccasionPerson).all()).toEqual([
			{ householdId: H, occasion: 'christmas', contactId: 'keep', onList: 1, updatedAt: 5 }
		]);
	});

	it('brings their fields, notes, dates, photos and interactions across', () => {
		db.insert(schema.contactField)
			.values({ id: 'f1', contactId: 'dup', kind: 'phone', value: '079' })
			.run();
		db.insert(schema.note)
			.values({ id: 'n1', contactId: 'dup', createdBy: U1, body: 'a note' })
			.run();
		db.insert(schema.importantDate)
			.values({ id: 'd1', contactId: 'dup', kind: 'anniversary', date: '2009-06-13' })
			.run();
		db.insert(schema.photo)
			.values({
				id: 'p1',
				householdId: H,
				contactId: 'dup',
				createdBy: U1,
				filePath: 'a.jpg',
				thumbPath: 'a-t.jpg',
				mime: 'image/jpeg'
			})
			.run();
		db.insert(schema.interaction)
			.values({ id: 'i1', contactId: 'dup', createdBy: U1, kind: 'call', happenedAt: '2026-01-01' })
			.run();

		expect(merge()).toBe(true);

		expect(db.select().from(schema.contactField).all()[0].contactId).toBe('keep');
		expect(db.select().from(schema.note).all()[0].contactId).toBe('keep');
		expect(db.select().from(schema.importantDate).all()[0].contactId).toBe('keep');
		expect(db.select().from(schema.photo).all()[0].contactId).toBe('keep');
		expect(db.select().from(schema.interaction).all()[0].contactId).toBe('keep');
		// The duplicate is gone and the survivor wears the merged profile.
		expect(
			db
				.select()
				.from(schema.contact)
				.all()
				.map((c) => c.id)
		).toEqual(['keep']);
		expect(db.select().from(schema.contact).all()[0].description).toBe('the merged one');
	});

	it('brings their gifts across, ideas and given alike (docs/dev/02 §2.25)', () => {
		db.insert(schema.gift)
			.values([
				{ id: 'g1', contactId: 'dup', createdBy: U1, state: 'idea', title: 'Teapot' },
				{
					id: 'g2',
					contactId: 'dup',
					createdBy: U1,
					state: 'given',
					title: 'Slippers',
					givenOn: '2024-12-24'
				}
			])
			.run();

		expect(merge()).toBe(true);

		expect(
			db
				.select()
				.from(schema.gift)
				.all()
				.map((g) => g.contactId)
		).toEqual(['keep', 'keep']);
	});

	it('makes the survivor the giver of what the merged record gives (§2.25.12)', () => {
		seedContact('tomy', 'Tomy');
		db.insert(schema.gift)
			.values([
				{ id: 'g1', contactId: 'tomy', createdBy: U1, state: 'idea', title: 'Puzzle' },
				{ id: 'g2', contactId: 'keep', createdBy: U1, state: 'idea', title: 'Candle' }
			])
			.run();
		db.update(schema.gift).set({ giverContactId: 'dup' }).run();

		expect(merge()).toBe(true);

		const givers = db.select().from(schema.gift).orderBy(schema.gift.id).all();
		// The one for the survivor came from themselves now, so it names nobody.
		expect(givers.map((g) => [g.id, g.giverContactId])).toEqual([
			['g1', 'keep'],
			['g2', null]
		]);
	});

	it('makes the survivor a giver beside the first too, named once and never for their own gift', () => {
		seedContact('tomy', 'Tomy');
		seedContact('ada', 'Ada');
		db.insert(schema.gift)
			.values([
				{ id: 'g1', contactId: 'tomy', createdBy: U1, state: 'idea', title: 'Puzzle' },
				{ id: 'g2', contactId: 'keep', createdBy: U1, state: 'idea', title: 'Candle' },
				{ id: 'g3', contactId: 'tomy', createdBy: U1, state: 'idea', title: 'Book' }
			])
			.run();
		db.update(schema.gift).set({ giverContactId: 'ada' }).where(eq(schema.gift.id, 'g1')).run();
		db.insert(schema.giftCoGiver)
			.values([
				// Beside the first: the merged record moves across.
				{ giftId: 'g1', position: 0, contactId: 'dup' },
				// Both of them were named: one stays.
				{ giftId: 'g3', position: 0, contactId: 'keep' },
				{ giftId: 'g3', position: 1, contactId: 'dup' },
				// A gift for the survivor would come from themselves.
				{ giftId: 'g2', position: 0, contactId: 'dup' }
			])
			.run();

		expect(merge()).toBe(true);

		expect(
			db
				.select()
				.from(schema.giftCoGiver)
				.orderBy(schema.giftCoGiver.giftId)
				.all()
				.map((r) => [r.giftId, r.position, r.contactId])
		).toEqual([
			['g1', 0, 'keep'],
			['g3', 0, 'keep']
		]);
	});

	it('brings their to-dos across, open and ticked alike (docs/dev/02 §2.26)', () => {
		db.insert(schema.todo)
			.values([
				{ id: 't1', contactId: 'dup', createdBy: U1, title: 'Give the book back' },
				{
					id: 't2',
					contactId: 'dup',
					createdBy: U1,
					title: 'Call',
					doneAt: 1,
					doneOn: '2026-11-01',
					doneBy: U1
				}
			])
			.run();

		expect(merge()).toBe(true);

		expect(
			db
				.select()
				.from(schema.todo)
				.all()
				.map((t) => t.contactId)
		).toEqual(['keep', 'keep']);
	});

	it('keeps a member pointing at themselves when their record is the one merged away', () => {
		db.update(schema.user).set({ selfContactId: 'dup' }).where(eq(schema.user.id, U1)).run();
		db.update(schema.user).set({ selfContactId: 'keep' }).where(eq(schema.user.id, U2)).run();

		expect(merge()).toBe(true);

		const byUser = new Map(
			db
				.select()
				.from(schema.user)
				.all()
				.map((u) => [u.id, u.selfContactId])
		);
		expect(byUser.get(U1)).toBe('keep');
		// positive control: the member already on the survivor is left where they were.
		expect(byUser.get(U2)).toBe('keep');
	});

	it('writes the merge to the log, in the same transaction', () => {
		expect(merge()).toBe(true);

		expect(db.select().from(schema.activityLog).all()[0]).toMatchObject({
			action: 'merge',
			entityId: 'dup',
			contactId: 'keep',
			summary: 'merged Duplicate Hans into Hans Müller'
		});
	});
});

describe('what would collide', () => {
	it('never leaves the survivor among the people of their own interaction (SV-12)', () => {
		seedContact('anna', 'Anna');
		db.insert(schema.interaction)
			.values([
				// About the duplicate, with the survivor along: after the merge it is about Hans.
				{ id: 'i-dup', contactId: 'dup', createdBy: U1, kind: 'call', happenedAt: '2026-01-01' },
				// About the survivor, with the duplicate along: the same, the other way round.
				{ id: 'i-keep', contactId: 'keep', createdBy: U1, kind: 'met', happenedAt: '2026-01-02' }
			])
			.run();
		db.insert(schema.interactionParticipant)
			.values([
				{ interactionId: 'i-dup', contactId: 'keep' },
				{ interactionId: 'i-dup', contactId: 'anna' },
				{ interactionId: 'i-keep', contactId: 'dup' }
			])
			.run();

		expect(merge()).toBe(true);

		// Anna is still along — the step drops only the survivor from what is about them.
		expect(db.select().from(schema.interactionParticipant).all()).toEqual([
			{ interactionId: 'i-dup', contactId: 'anna' }
		]);
	});

	it('keeps a tag the survivor already had, and takes the one they did not', () => {
		db.insert(schema.tag)
			.values([
				{ id: 't-both', householdId: H, name: 'Nachbarn', color: 'blue' },
				{ id: 't-only', householdId: H, name: 'Chor', color: 'green' }
			])
			.run();
		db.insert(schema.contactTag)
			.values([
				{ contactId: 'keep', tagId: 't-both' },
				{ contactId: 'dup', tagId: 't-both' },
				{ contactId: 'dup', tagId: 't-only' }
			])
			.run();

		expect(merge()).toBe(true);

		const tags = db.select().from(schema.contactTag).all();
		expect(tags.map((t) => t.tagId).sort()).toEqual(['t-both', 't-only']);
		expect(tags.every((t) => t.contactId === 'keep')).toBe(true);
	});

	it('drops the link that ran between the two, which would now point at one person', () => {
		db.insert(schema.relationship)
			.values({
				id: 'r-between',
				householdId: H,
				fromContactId: 'keep',
				toContactId: 'dup',
				typeId: 'friend',
				createdBy: U1
			})
			.run();

		expect(merge()).toBe(true);

		expect(db.select().from(schema.relationship).all()).toHaveLength(0);
	});

	it('keeps one link where both records had the same one', () => {
		seedContact('lena', 'Lena');
		db.insert(schema.relationship)
			.values([
				{
					id: 'r-keep',
					householdId: H,
					fromContactId: 'keep',
					toContactId: 'lena',
					typeId: 'parent_child',
					parentKind: 'biological',
					createdBy: U1
				},
				{
					id: 'r-dup',
					householdId: H,
					fromContactId: 'dup',
					toContactId: 'lena',
					typeId: 'parent_child',
					parentKind: 'biological',
					createdBy: U1
				}
			])
			.run();

		expect(merge()).toBe(true);

		const rels = db.select().from(schema.relationship).all();
		expect(rels).toHaveLength(1);
		expect(rels[0]).toMatchObject({ id: 'r-keep', fromContactId: 'keep' });
	});

	it('brings a link of a different type across untouched', () => {
		// The positive control for the two above: nothing collides, so nothing is dropped.
		seedContact('lena', 'Lena');
		db.insert(schema.relationship)
			.values({
				id: 'r-dup',
				householdId: H,
				fromContactId: 'dup',
				toContactId: 'lena',
				typeId: 'friend',
				createdBy: U1
			})
			.run();

		expect(merge()).toBe(true);

		expect(db.select().from(schema.relationship).all()[0]).toMatchObject({
			id: 'r-dup',
			fromContactId: 'keep'
		});
	});

	it('joins two journal entries written about the same day, keeping both bodies', () => {
		// One entry per (contact, author, day, visibility), so the rows cannot both survive, but neither may what somebody wrote.
		db.insert(schema.journalEntry)
			.values([
				{
					id: 'j-keep',
					contactId: 'keep',
					subjectKey: 'keep',
					createdBy: U1,
					visibility: 'shared',
					entryDate: '2026-05-01',
					body: 'saw him at the market'
				},
				{
					id: 'j-dup',
					contactId: 'dup',
					subjectKey: 'dup',
					createdBy: U1,
					visibility: 'shared',
					entryDate: '2026-05-01',
					body: 'he was buying pears'
				}
			])
			.run();
		db.insert(schema.photo)
			.values({
				id: 'p-j',
				householdId: H,
				journalEntryId: 'j-dup',
				createdBy: U1,
				filePath: 'j.jpg',
				thumbPath: 'j-t.jpg',
				mime: 'image/jpeg'
			})
			.run();

		expect(merge()).toBe(true);

		const entries = db.select().from(schema.journalEntry).all();
		expect(entries).toHaveLength(1);
		expect(entries[0].body).toBe('saw him at the market\n\nhe was buying pears');
		// The picture inside the entry that was folded in comes along.
		expect(db.select().from(schema.photo).all()[0].journalEntryId).toBe('j-keep');
	});

	it('keeps the tags of both entries when it joins their day', () => {
		db.insert(schema.journalEntry)
			.values([
				{
					id: 'j-keep',
					contactId: 'keep',
					subjectKey: 'keep',
					createdBy: U1,
					entryDate: '2026-05-01',
					body: '#market'
				},
				{
					id: 'j-dup',
					contactId: 'dup',
					subjectKey: 'dup',
					createdBy: U1,
					entryDate: '2026-05-01',
					body: '#market #pears'
				}
			])
			.run();
		db.insert(schema.entryTag)
			.values([
				{ id: 't-market', householdId: H, name: 'market', key: 'market' },
				{ id: 't-pears', householdId: H, name: 'pears', key: 'pears' }
			])
			.run();
		db.insert(schema.journalEntryTag)
			.values([
				{ journalEntryId: 'j-keep', entryTagId: 't-market' },
				{ journalEntryId: 'j-dup', entryTagId: 't-market' },
				{ journalEntryId: 'j-dup', entryTagId: 't-pears' }
			])
			.run();

		expect(merge()).toBe(true);

		const carried = db.select().from(schema.journalEntryTag).all();
		expect(carried.map((t) => [t.journalEntryId, t.entryTagId]).sort()).toEqual([
			['j-keep', 't-market'],
			['j-keep', 't-pears']
		]);
	});

	it('moves a journal entry whose day the survivor has nothing in', () => {
		db.insert(schema.journalEntry)
			.values([
				{
					id: 'j-keep',
					contactId: 'keep',
					subjectKey: 'keep',
					createdBy: U1,
					visibility: 'shared',
					entryDate: '2026-05-01',
					body: 'one day'
				},
				{
					id: 'j-dup',
					contactId: 'dup',
					subjectKey: 'dup',
					createdBy: U1,
					visibility: 'shared',
					entryDate: '2026-05-02',
					body: 'another day'
				}
			])
			.run();

		expect(merge()).toBe(true);

		const entries = db.select().from(schema.journalEntry).all();
		expect(entries).toHaveLength(2);
		expect(entries.every((e) => e.contactId === 'keep')).toBe(true);
	});

	it('leaves one membership where both records were in the same circle', () => {
		db.insert(schema.circle)
			.values([
				{ id: 'c-both', householdId: H, name: 'Chor', kind: 'other', createdBy: U1 },
				{ id: 'c-only', householdId: H, name: 'Turnverein', kind: 'other', createdBy: U1 }
			])
			.run();
		db.insert(schema.circleMembership)
			.values([
				{ id: 'm-keep', circleId: 'c-both', contactId: 'keep', createdBy: U1 },
				{ id: 'm-dup', circleId: 'c-both', contactId: 'dup', createdBy: U1 },
				{ id: 'm-other', circleId: 'c-only', contactId: 'dup', createdBy: U1 }
			])
			.run();

		expect(merge()).toBe(true);

		const memberships = db.select().from(schema.circleMembership).all();
		expect(memberships.map((m) => m.id).sort()).toEqual(['m-keep', 'm-other']);
		expect(memberships.every((m) => m.contactId === 'keep')).toBe(true);
	});

	it('keeps one open idea of a group for the survivor, the other one alone (§2.25.11)', () => {
		db.insert(schema.giftGroup)
			.values({ id: 'gg', householdId: H, createdBy: U1, title: 'Puzzle' })
			.run();
		db.insert(schema.gift)
			.values([
				{
					id: 'g-keep',
					contactId: 'keep',
					createdBy: U1,
					state: 'idea',
					title: 'Puzzle',
					groupId: 'gg'
				},
				{
					id: 'g-dup',
					contactId: 'dup',
					createdBy: U1,
					state: 'bought',
					title: 'Puzzle',
					groupId: 'gg'
				},
				{
					id: 'g-given',
					contactId: 'dup',
					createdBy: U1,
					state: 'given',
					title: 'Puzzle',
					groupId: 'gg',
					givenOn: '2025-12-24'
				}
			])
			.run();

		expect(merge()).toBe(true);

		const gifts = db.select().from(schema.gift).all();
		expect(gifts.map((g) => [g.id, g.contactId, g.groupId]).sort()).toEqual([
			['g-dup', 'keep', null],
			['g-given', 'keep', 'gg'],
			['g-keep', 'keep', 'gg']
		]);
	});

	it('leaves an open idea of a group in it when the survivor had none there', () => {
		db.insert(schema.giftGroup)
			.values({ id: 'gg', householdId: H, createdBy: U1, title: 'Puzzle' })
			.run();
		db.insert(schema.gift)
			.values([
				{
					id: 'g-keep',
					contactId: 'keep',
					createdBy: U1,
					state: 'given',
					title: 'Puzzle',
					groupId: 'gg',
					givenOn: '2025-12-24'
				},
				{
					id: 'g-dup',
					contactId: 'dup',
					createdBy: U1,
					state: 'idea',
					title: 'Puzzle',
					groupId: 'gg'
				}
			])
			.run();

		expect(merge()).toBe(true);

		expect(
			db
				.select()
				.from(schema.gift)
				.all()
				.every((g) => g.groupId === 'gg')
		).toBe(true);
	});

	/** Julia-like: U2's own person and the duplicate in one surprise, the survivor too. */
	const surpriseGroup = (self: string) => {
		seedContact('mem', 'Member');
		db.update(schema.user).set({ selfContactId: self }).where(eq(schema.user.id, U2)).run();
		db.insert(schema.giftGroup)
			.values({ id: 'gg', householdId: H, createdBy: U1, title: 'Puzzle' })
			.run();
		db.insert(schema.gift)
			.values(
				['keep', 'dup', 'mem'].map((contactId) => ({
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
	};
	const groupsNow = () =>
		db
			.select()
			.from(schema.gift)
			.all()
			.map((g) => [g.id, g.groupId])
			.sort();

	it('keeps the duplicate in a surprise a member would otherwise see it from', () => {
		surpriseGroup('mem');

		expect(merge()).toBe(true);

		expect(groupsNow()).toEqual([
			['g-dup', 'gg'],
			['g-keep', 'gg'],
			['g-mem', 'gg']
		]);
	});

	it('lets the duplicate go alone where the survivor’s member was removed', () => {
		surpriseGroup('mem');
		db.update(schema.user).set({ removedAt: 1 }).where(eq(schema.user.id, U2)).run();

		expect(merge()).toBe(true);

		expect(groupsNow()).toContainEqual(['g-dup', null]);
	});

	it('lets the duplicate go alone where the survivor is the only member it is kept from', () => {
		surpriseGroup('dup');

		expect(merge()).toBe(true);

		db.delete(schema.gift).where(eq(schema.gift.id, 'g-mem')).run();
		expect(groupsNow()).toEqual([
			['g-dup', null],
			['g-keep', 'gg']
		]);
	});

	it('rewrites the merged person’s @-mention in notes and moments to the survivor (§2.2)', () => {
		db.insert(schema.note)
			.values({
				id: 'n1',
				contactId: 'keep',
				createdBy: U1,
				body: 'walked with @{contact:dup} and @{contact:dupe}, then @{contact:dup} again'
			})
			.run();
		db.insert(schema.journalEntry)
			.values({
				id: 'j1',
				contactId: 'keep',
				subjectKey: 'keep',
				createdBy: U1,
				visibility: 'shared',
				entryDate: '2026-05-01',
				body: 'coffee with @{contact:dup}'
			})
			.run();

		expect(merge()).toBe(true);

		expect(db.select().from(schema.note).get()?.body).toBe(
			'walked with @{contact:keep} and @{contact:dupe}, then @{contact:keep} again'
		);
		expect(db.select().from(schema.journalEntry).get()?.body).toBe('coffee with @{contact:keep}');
	});

	describe('one birthday (§2.13.2)', () => {
		const birthdays = () =>
			db
				.select({ id: schema.importantDate.id, contactId: schema.importantDate.contactId })
				.from(schema.importantDate)
				.all();
		const dupDates = () =>
			db
				.insert(schema.importantDate)
				.values([
					{ id: 'd-dup', contactId: 'dup', kind: 'birthday', date: '1981-01-01' },
					{ id: 'd-ann', contactId: 'dup', kind: 'anniversary', date: '2009-06-13' }
				])
				.run();

		it('drops the merged record’s birthday when the survivor’s record has a birth date', () => {
			db.update(schema.contact)
				.set({ birthDate: '1980-05-05' })
				.where(eq(schema.contact.id, 'keep'))
				.run();
			dupDates();

			expect(
				mergeContacts(db, viewer, {
					keepId: 'keep',
					mergedId: 'dup',
					profile: { ...PROFILE, birthDate: '1980-05-05' },
					audit,
					updatedAt: 999
				})
			).toBe(true);

			expect(birthdays()).toEqual([{ id: 'd-ann', contactId: 'keep' }]);
			expect(db.select().from(schema.contact).get()?.birthDate).toBe('1980-05-05');
		});

		it('drops the merged record’s birthday when the survivor has a birthday date', () => {
			db.insert(schema.importantDate)
				.values({ id: 'd-keep', contactId: 'keep', kind: 'birthday', date: '1980-05-05' })
				.run();
			dupDates();

			expect(merge()).toBe(true);

			expect(birthdays().sort((a, b) => a.id.localeCompare(b.id))).toEqual([
				{ id: 'd-ann', contactId: 'keep' },
				{ id: 'd-keep', contactId: 'keep' }
			]);
		});

		it('keeps the merged record’s birthday when the survivor only has an estimated birth year', () => {
			db.update(schema.contact)
				.set({ birthDate: '1986', birthDatePrecision: 'age' })
				.where(eq(schema.contact.id, 'keep'))
				.run();
			dupDates();

			expect(
				mergeContacts(db, viewer, {
					keepId: 'keep',
					mergedId: 'dup',
					profile: { ...PROFILE, birthDate: '1986', birthDatePrecision: 'age' },
					audit,
					updatedAt: 999
				})
			).toBe(true);

			expect(birthdays().sort((a, b) => a.id.localeCompare(b.id))).toEqual([
				{ id: 'd-ann', contactId: 'keep' },
				{ id: 'd-dup', contactId: 'keep' }
			]);
		});

		it('writes a whole birth date over the survivor’s estimated birth year', () => {
			db.update(schema.contact)
				.set({ birthDate: '1986', birthDatePrecision: 'age' })
				.where(eq(schema.contact.id, 'keep'))
				.run();

			expect(
				mergeContacts(db, viewer, {
					keepId: 'keep',
					mergedId: 'dup',
					profile: { ...PROFILE, birthDate: '1981-01-01', birthDatePrecision: 'full' },
					audit,
					updatedAt: 999
				})
			).toBe(true);

			const survivor = db
				.select({
					birthDate: schema.contact.birthDate,
					birthDatePrecision: schema.contact.birthDatePrecision
				})
				.from(schema.contact)
				.where(eq(schema.contact.id, 'keep'))
				.get();
			expect(survivor).toEqual({ birthDate: '1981-01-01', birthDatePrecision: 'full' });
		});

		it('does not write the merged record’s birth date onto a survivor with a birthday date', () => {
			db.insert(schema.importantDate)
				.values({ id: 'd-keep', contactId: 'keep', kind: 'birthday', date: '05-05' })
				.run();

			expect(
				mergeContacts(db, viewer, {
					keepId: 'keep',
					mergedId: 'dup',
					profile: { ...PROFILE, birthDate: '1981-01-01', birthDatePrecision: 'full' },
					audit,
					updatedAt: 999
				})
			).toBe(true);

			const survivor = db
				.select({ birthDate: schema.contact.birthDate })
				.from(schema.contact)
				.where(eq(schema.contact.id, 'keep'))
				.get();
			expect(survivor).toEqual({ birthDate: null });
		});

		describe('a survivor whose birthday row names no year', () => {
			type Born = [date: string | null, precision: 'full' | 'month_day' | 'year' | 'age'];
			const born = (id: string, [birthDate, birthDatePrecision]: Born) =>
				db
					.update(schema.contact)
					.set({ birthDate, birthDatePrecision })
					.where(eq(schema.contact.id, id))
					.run();
			const birthday = (id: string, contactId: string, date: string) =>
				db.insert(schema.importantDate).values({ id, contactId, kind: 'birthday', date }).run();

			function mergeAndRead(survivor: Born, duplicate: Born, rows: Record<string, string>) {
				born('keep', survivor);
				born('dup', duplicate);
				for (const [contactId, date] of Object.entries(rows)) {
					birthday(`d-${contactId}`, contactId, date);
				}
				const [birthDate, birthDatePrecision] = survivor[0] === null ? duplicate : survivor;
				expect(
					mergeContacts(db, viewer, {
						keepId: 'keep',
						mergedId: 'dup',
						profile: { ...PROFILE, birthDate, birthDatePrecision },
						audit,
						updatedAt: 999
					})
				).toBe(true);
				expect(birthdays()).toEqual([{ id: 'd-keep', contactId: 'keep' }]);
				const record = db.select().from(schema.contact).where(eq(schema.contact.id, 'keep')).get()!;
				return [record.birthDate, record.birthDatePrecision];
			}

			const BLANK: Born = [null, 'full'];
			const YEARLESS = { keep: '--05-05' };

			it.each<[string, Born, Born, Record<string, string>, Born]>([
				['the duplicate’s record date', BLANK, ['1981-05-05', 'full'], {}, ['1981', 'year']],
				['the duplicate’s bare year', BLANK, ['1981', 'year'], {}, ['1981', 'year']],
				['the duplicate’s birthday row', BLANK, BLANK, { dup: '1981-05-05' }, ['1981', 'year']],
				[
					'the duplicate’s row over their record',
					BLANK,
					['1980-05-05', 'full'],
					{ dup: '1981-05-05' },
					['1981', 'year']
				],
				[
					'the record beside a year-less row',
					BLANK,
					['1981-05-05', 'full'],
					{ dup: '--05-05' },
					['1981', 'year']
				],
				['the duplicate’s estimate', BLANK, ['1981', 'age'], {}, ['1981', 'age']],
				[
					'a recorded year over the survivor’s estimate',
					['1986', 'age'],
					['1981-05-05', 'full'],
					{},
					['1981', 'year']
				],
				[
					'the survivor’s estimate over another estimate',
					['1986', 'age'],
					['1981', 'age'],
					{},
					['1986', 'age']
				],
				['the survivor’s own year', ['1979', 'year'], ['1981-05-05', 'full'], {}, ['1979', 'year']],
				[
					'the survivor’s own day',
					['--05-05', 'month_day'],
					['1981-05-05', 'full'],
					{},
					['--05-05', 'month_day']
				],
				['no year anywhere', BLANK, ['--06-06', 'month_day'], {}, BLANK]
			])('keeps %s', (_, survivor, duplicate, dupRow, expected) => {
				expect(mergeAndRead(survivor, duplicate, { ...YEARLESS, ...dupRow })).toEqual(expected);
			});

			it('leaves the record blank when the survivor’s row names a year', () => {
				expect(mergeAndRead(BLANK, ['1981-05-05', 'full'], { keep: '1980-05-05' })).toEqual(BLANK);
			});
		});

		describe('a survivor with an estimate and no birthday date', () => {
			type Born = [date: string | null, precision: 'full' | 'month_day' | 'year' | 'age'];
			const BLANK: Born = [null, 'full'];

			function mergeAndRead(duplicate: Born, rowDate: string) {
				const record = ([birthDate, birthDatePrecision]: Born) => ({
					...PROFILE,
					birthDate,
					birthDatePrecision
				});
				const survivor = record(['1986', 'age']);
				const other = record(duplicate);
				for (const [id, profile] of [
					['keep', survivor],
					['dup', other]
				] as const) {
					db.update(schema.contact)
						.set({
							birthDate: profile.birthDate,
							birthDatePrecision: profile.birthDatePrecision
						})
						.where(eq(schema.contact.id, id))
						.run();
				}
				db.insert(schema.importantDate)
					.values({ id: 'd-dup', contactId: 'dup', kind: 'birthday', date: rowDate })
					.run();
				expect(
					mergeContacts(db, viewer, {
						keepId: 'keep',
						mergedId: 'dup',
						profile: mergeProfiles(survivor, other),
						audit,
						updatedAt: 999
					})
				).toBe(true);
				expect(birthdays()).toEqual([{ id: 'd-dup', contactId: 'keep' }]);
				const kept = db.select().from(schema.contact).where(eq(schema.contact.id, 'keep')).get()!;
				return [kept.birthDate, kept.birthDatePrecision];
			}

			it.each<[string, Born, string, Born]>([
				['no estimate beside a moved birthday with a year', BLANK, '1981-05-05', BLANK],
				['the other’s bare year', ['1980', 'year'], '1981-05-05', ['1980', 'year']],
				['no estimate of either record', ['1981', 'age'], '1981-05-05', BLANK],
				['the other’s record date', ['1980-05-05', 'full'], '1981-05-05', ['1980-05-05', 'full']],
				['its estimate beside a moved birthday without a year', BLANK, '--05-05', ['1986', 'age']]
			])('keeps %s', (_, duplicate, rowDate, expected) => {
				expect(mergeAndRead(duplicate, rowDate)).toEqual(expected);
			});
		});

		it('brings the merged record’s birthday to a survivor without one', () => {
			dupDates();

			expect(merge()).toBe(true);

			expect(birthdays().sort((a, b) => a.id.localeCompare(b.id))).toEqual([
				{ id: 'd-ann', contactId: 'keep' },
				{ id: 'd-dup', contactId: 'keep' }
			]);
		});
	});

	it('keeps one mention where a note named both records', () => {
		db.insert(schema.note)
			.values({ id: 'n1', contactId: 'keep', createdBy: U1, body: 'about them' })
			.run();
		db.insert(schema.noteMention)
			.values([
				{ noteId: 'n1', contactId: 'keep' },
				{ noteId: 'n1', contactId: 'dup' }
			])
			.run();

		expect(merge()).toBe(true);

		expect(db.select().from(schema.noteMention).all()).toEqual([
			{ noteId: 'n1', contactId: 'keep' }
		]);
	});
});

describe('a partnership after a merge with somebody who has died', () => {
	it('stays stored current and reads widowed once either record said dead', async () => {
		seedContact('anna', 'Anna Müller');
		db.insert(schema.relationship)
			.values({
				id: 'r-1',
				householdId: H,
				createdBy: U1,
				typeId: 'spouse',
				fromContactId: 'anna',
				toContactId: 'dup'
			})
			.run();

		expect(
			mergeContacts(db, viewer, {
				keepId: 'keep',
				mergedId: 'dup',
				profile: { ...PROFILE, isDeceased: true, deathDate: '2021-03-03' },
				audit,
				updatedAt: 999
			})
		).toBe(true);

		expect(db.select().from(schema.relationship).all()[0]?.status).toBe('current');
		const [tie] = await createDrizzleRelationshipTieReads(db).listForContactVisibleTo(
			viewer,
			'anna'
		);
		expect(tie).toMatchObject({ otherContactId: 'keep', reading: 'widowed', endDay: '2021-03-03' });
	});
});

describe('links in their stored order (docs/dev/03 §relationship)', () => {
	// 'dup' < 'elias' < 'keep': dup's symmetric link to Elias is stored (dup, elias) and a plain repoint would leave (keep, elias), the wrong way round.
	const link = (
		id: string,
		fromContactId: string,
		toContactId: string,
		typeId: string,
		fields: Partial<typeof schema.relationship.$inferInsert> = {}
	) =>
		db
			.insert(schema.relationship)
			.values({
				id,
				householdId: H,
				fromContactId,
				toContactId,
				typeId,
				parentKind: typeId === 'parent_child' ? 'biological' : null,
				createdBy: U1,
				...fields
			})
			.run();
	const links = () =>
		db
			.select()
			.from(schema.relationship)
			.all()
			.sort((a, b) => a.id.localeCompare(b.id));

	beforeEach(() => {
		seedContact('elias', 'Elias');
		seedContact('lena', 'Lena');
	});

	it('stores a moved symmetric link sorted when the third person sorts between the two', async () => {
		link('r-dup', 'dup', 'elias', 'friend');

		expect(merge()).toBe(true);

		expect(links()).toMatchObject([{ id: 'r-dup', fromContactId: 'elias', toContactId: 'keep' }]);
		// The duplicate check asks for the sorted pair, so adding it again from Elias is refused.
		const pair = relationshipPair('keep', 'elias', true);
		expect(
			await createDrizzleRelationshipRepository(db).exists(
				pair.fromContactId,
				pair.toContactId,
				'friend'
			)
		).toBe(true);
	});

	it('sorts it when the survivor is the one that sorts first', () => {
		link('r-keep-side', 'elias', 'keep', 'friend');

		expect(merge(viewer, 'dup', 'keep')).toBe(true);

		expect(links()).toMatchObject([
			{ id: 'r-keep-side', fromContactId: 'dup', toContactId: 'elias' }
		]);
	});

	it('folds a symmetric link the survivor already has into theirs, whatever order the move gave it', () => {
		link('r-dup', 'dup', 'elias', 'friend', { note: 'met at uni', sinceDate: '2004-09-01' });
		link('r-keep', 'elias', 'keep', 'friend');

		expect(merge()).toBe(true);

		expect(links()).toEqual([
			expect.objectContaining({
				id: 'r-keep',
				fromContactId: 'elias',
				toContactId: 'keep',
				note: 'met at uni',
				sinceDate: '2004-09-01'
			})
		]);
	});

	it('keeps the survivor’s own description, since date and status on a folded link', () => {
		link('r-dup', 'dup', 'elias', 'friend', {
			note: 'met at uni',
			sinceDate: '2004-09-01',
			status: 'current',
			updatedAt: 1
		});
		link('r-keep', 'elias', 'keep', 'friend', {
			note: 'neighbours',
			sinceDate: '1999-01-01',
			status: 'former',
			updatedAt: 1
		});

		expect(merge()).toBe(true);

		expect(links()).toEqual([
			expect.objectContaining({
				id: 'r-keep',
				note: 'neighbours',
				sinceDate: '1999-01-01',
				status: 'former',
				updatedAt: 1
			})
		]);
	});

	it('fills the survivor’s blanks on a directed link both records had', () => {
		link('r-dup', 'dup', 'lena', 'parent_child', { note: 'adopted in 2010' });
		link('r-keep', 'keep', 'lena', 'parent_child', { sinceDate: '2010-05-01', updatedAt: 1 });

		expect(merge()).toBe(true);

		expect(links()).toEqual([
			expect.objectContaining({
				id: 'r-keep',
				fromContactId: 'keep',
				toContactId: 'lena',
				note: 'adopted in 2010',
				sinceDate: '2010-05-01',
				updatedAt: 999
			})
		]);
	});

	it('never re-sorts a directed link, whichever end the merged record was', () => {
		// Positive control for the sorting: from stays the forward-label side even where the survivor's id sorts after the other end's.
		link('r-parent', 'dup', 'elias', 'parent_child');
		link('r-child', 'elias', 'dup', 'grandparent_grandchild');

		expect(merge()).toBe(true);

		expect(links()).toMatchObject([
			{ id: 'r-child', fromContactId: 'elias', toContactId: 'keep' },
			{ id: 'r-parent', fromContactId: 'keep', toContactId: 'elias' }
		]);
	});

	it('moves every link unchanged where nothing collides', () => {
		link('r-1', 'dup', 'lena', 'friend', { note: 'school', sinceDate: '1990-01-01', updatedAt: 1 });
		link('r-2', 'dup', 'elias', 'colleague', { status: 'former', updatedAt: 1 });
		link('r-3', 'lena', 'dup', 'parent_child', { updatedAt: 1 });
		link('r-4', 'keep', 'lena', 'sibling', { updatedAt: 1 });

		expect(merge()).toBe(true);

		expect(links()).toMatchObject([
			{ id: 'r-1', fromContactId: 'keep', toContactId: 'lena', note: 'school', updatedAt: 1 },
			{ id: 'r-2', fromContactId: 'elias', toContactId: 'keep', status: 'former', updatedAt: 1 },
			{ id: 'r-3', fromContactId: 'lena', toContactId: 'keep', updatedAt: 1 },
			{ id: 'r-4', fromContactId: 'keep', toContactId: 'lena', updatedAt: 1 }
		]);
	});

	it('drops every link between the two, symmetric or either way directed, and keeps the rest', () => {
		link('r-sym', 'dup', 'keep', 'friend');
		link('r-there', 'dup', 'keep', 'parent_child');
		link('r-back', 'keep', 'dup', 'parent_child');
		link('r-other', 'dup', 'elias', 'friend');

		expect(merge()).toBe(true);

		expect(links()).toMatchObject([{ id: 'r-other', fromContactId: 'elias', toContactId: 'keep' }]);
	});

	it('leaves every link as it was when the merge is refused', () => {
		seedContact('theirs', 'Theirs', 'private', U2);
		link('r-theirs', 'theirs', 'elias', 'friend');

		expect(merge(viewer, 'keep', 'theirs')).toBe(false);

		expect(links()).toMatchObject([{ id: 'r-theirs', fromContactId: 'theirs' }]);
	});
});

describe('the link to Immich', () => {
	const PERSON_A = '0b1e2a3c-4d5e-4f60-8a1b-2c3d4e5f6a70';
	const PERSON_B = '0c2e3a4b-5d6e-4f70-9a2b-3c4d5e6f7a81';
	const linkOf = (contactId: string, immichPersonId: string) =>
		db
			.insert(schema.immichLink)
			.values({ contactId, immichPersonId, linkedBy: U1, linkedAt: 1 })
			.run();

	it('carries the merged record’s link to a survivor that had none', () => {
		linkOf('dup', PERSON_A);
		expect(merge()).toBe(true);
		expect(db.select().from(schema.immichLink).all()).toEqual([
			{ contactId: 'keep', immichPersonId: PERSON_A, linkedBy: U1, linkedAt: 1 }
		]);
	});

	it('keeps the survivor’s link when both records were linked (docs/dev/02 §2.24.5)', () => {
		linkOf('keep', PERSON_A);
		linkOf('dup', PERSON_B);
		expect(merge()).toBe(true);
		expect(
			db
				.select()
				.from(schema.immichLink)
				.all()
				.map((l) => [l.contactId, l.immichPersonId])
		).toEqual([['keep', PERSON_A]]);
	});
});

describe('ignored Immich proposals', () => {
	const PERSON_A = '0b1e2a3c-4d5e-4f60-8a1b-2c3d4e5f6a70';
	const PERSON_B = '0c2e3a4b-5d6e-4f70-9a2b-3c4d5e6f7a81';
	const ignore = (contactId: string, immichPersonId: string, ignoredAt: number) =>
		db
			.insert(schema.immichIgnore)
			.values({ contactId, immichPersonId, ignoredBy: U1, ignoredAt })
			.run();

	it('carries the merged record’s ignored pairs, keeping the survivor’s own record of a pair', () => {
		ignore('keep', PERSON_A, 1);
		ignore('dup', PERSON_A, 2);
		ignore('dup', PERSON_B, 3);
		expect(merge()).toBe(true);
		expect(
			db
				.select()
				.from(schema.immichIgnore)
				.all()
				.map((row) => [row.contactId, row.immichPersonId, row.ignoredAt])
		).toEqual([
			['keep', PERSON_A, 1],
			['keep', PERSON_B, 3]
		]);
	});
});

describe('profile pictures cut from a group photo', () => {
	// One cut per person and photo (docs/dev/02 §2.14), so both records cut from one class photo would otherwise clash.
	function seedCut(id: string, contactId: string) {
		db.insert(schema.photo)
			.values({
				id,
				householdId: H,
				contactId,
				framingOf: 'class',
				cropX: 0,
				cropY: 0,
				cropSize: 300,
				createdBy: U1,
				filePath: `${id}.jpg`,
				thumbPath: `${id}_t.jpg`,
				mime: 'image/jpeg'
			})
			.run();
		db.update(schema.contact)
			.set({ avatarPhotoId: id })
			.where(eq(schema.contact.id, contactId))
			.run();
	}

	beforeEach(() => {
		db.insert(schema.circle)
			.values({ id: 'k', householdId: H, createdBy: U1, name: 'Class' })
			.run();
		db.insert(schema.photo)
			.values({
				id: 'class',
				householdId: H,
				circleId: 'k',
				createdBy: U1,
				filePath: 'c.jpg',
				thumbPath: 'c_t.jpg',
				mime: 'image/jpeg',
				createdAt: 42
			})
			.run();
	});

	const photoRow = (id: string) =>
		db.select().from(schema.photo).where(eq(schema.photo.id, id)).get();

	it('keeps the survivor’s cut worn and turns the other record’s into a photo of their own', () => {
		seedCut('cut-keep', 'keep');
		seedCut('cut-dup', 'dup');
		expect(
			mergeContacts(db, viewer, {
				keepId: 'keep',
				mergedId: 'dup',
				profile: { ...PROFILE, avatarPhotoId: 'cut-keep' },
				audit,
				updatedAt: 999
			})
		).toBe(true);
		expect(photoRow('cut-keep')).toMatchObject({ contactId: 'keep', framingOf: 'class' });
		expect(photoRow('cut-dup')).toMatchObject({
			contactId: 'keep',
			framingOf: null,
			cutFrom: 'class',
			createdAt: 42
		});
	});

	it('turns the survivor’s own cut into a photo when the merged record’s picture is kept', () => {
		seedCut('cut-keep', 'keep');
		seedCut('cut-dup', 'dup');
		mergeContacts(db, viewer, {
			keepId: 'keep',
			mergedId: 'dup',
			profile: { ...PROFILE, avatarPhotoId: 'cut-dup' },
			audit,
			updatedAt: 999
		});
		expect(photoRow('cut-keep')).toMatchObject({ framingOf: null, cutFrom: 'class' });
		// The picture that is worn stays worn, now as a photo of their own.
		expect(photoRow('cut-dup')).toMatchObject({ contactId: 'keep', framingOf: null });
		expect(
			db.select().from(schema.contact).where(eq(schema.contact.id, 'keep')).get()?.avatarPhotoId
		).toBe('cut-dup');
	});
});

describe('what it refuses', () => {
	it('refuses a record the viewer cannot see, and changes nothing', () => {
		seedContact('theirs', 'Theirs', 'private', U2);
		db.insert(schema.contactField)
			.values({ id: 'f1', contactId: 'theirs', kind: 'phone', value: '079' })
			.run();

		expect(merge(viewer, 'keep', 'theirs')).toBe(false);
		expect(db.select().from(schema.contactField).all()[0].contactId).toBe('theirs');
		expect(db.select().from(schema.contact).all()).toHaveLength(3);
		expect(db.select().from(schema.activityLog).all()).toHaveLength(0);

		// positive control: the admin who owns it can merge it.
		expect(merge(viewerU2, 'keep', 'theirs')).toBe(true);
		expect(db.select().from(schema.contactField).all()[0].contactId).toBe('keep');
	});

	it('refuses a member, who sees both, and changes nothing', () => {
		expect(merge({ ...viewer, isAdmin: false })).toBe(false);
		expect(db.select().from(schema.contact).all()).toHaveLength(2);
		expect(db.select().from(schema.activityLog).all()).toHaveLength(0);

		// positive control: the same pair, merged by an admin.
		expect(merge(viewer)).toBe(true);
	});

	it('refuses a shared record merged into a private survivor, and changes nothing', () => {
		// Checked again inside the write: the survivor may have turned private since the read.
		seedContact('mine', 'Mine', 'private');
		db.insert(schema.note)
			.values({ id: 'n1', contactId: 'dup', createdBy: U2, visibility: 'shared', body: 'Hi' })
			.run();

		expect(() => merge(viewer, 'mine', 'dup')).toThrow(MergeWouldHideRecordsError);
		expect(db.select().from(schema.note).all()[0].contactId).toBe('dup');
		expect(db.select().from(schema.contact).all()).toHaveLength(3);
		expect(db.select().from(schema.activityLog).all()).toHaveLength(0);

		// positive control: the same note merges into a shared survivor.
		expect(merge(viewer, 'keep', 'dup')).toBe(true);
		expect(db.select().from(schema.note).all()[0].contactId).toBe('keep');
	});

	it('refuses to merge a record into itself', () => {
		expect(merge(viewer, 'keep', 'keep')).toBe(false);
		expect(db.select().from(schema.contact).all()).toHaveLength(2);
	});
});
