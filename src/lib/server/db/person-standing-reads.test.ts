import { beforeEach, describe, expect, it } from 'bun:test';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { NO_RECORDS, type RecordCounts } from '../../commands/record-counts';
import { MERGE_PLAN } from '../domain/contacts/merge-plan';
import { testDb } from '../testing/test-db';
import { createDrizzleContactRepository } from './contact-repository';
import { createDrizzlePersonStandingReads } from './person-standing-reads';
import * as schema from './schema';
import { seedRelationshipTypes } from './seed';

const viewer = { id: 'u1', householdId: 'h1' };
const other = { id: 'u2', householdId: 'h1' };

let db: BunSQLiteDatabase<typeof schema>;
beforeEach(() => {
	({ db } = testDb());
	seedRelationshipTypes(db);
	db.insert(schema.household).values({ id: 'h1', name: 'H' }).run();
	db.insert(schema.user)
		.values(['u1', 'u2'].map((id) => ({ id, householdId: 'h1', email: `${id}@x.test`, name: id })))
		.run();
	const person = { householdId: 'h1', createdBy: 'u1', createdAt: 7 };
	db.insert(schema.contact)
		.values([
			{ id: 'lea', ...person, displayName: 'Lea' },
			{ id: 'ben', ...person, displayName: 'Ben' },
			{ id: 'secret', ...person, displayName: 'Secret', visibility: 'private' }
		])
		.run();
});

const standings = (as = viewer, ids = ['lea', 'ben', 'secret']) =>
	createDrizzlePersonStandingReads(db).standingsOf(as, ids);
const countsOf = async (id: string, as = viewer) => (await standings(as))[id]?.counts;
const counted = (over: Partial<RecordCounts>) => ({ ...NO_RECORDS, ...over });

/** One of everything on Lea, `u1` its author. */
function fillLea() {
	const onLea = { contactId: 'lea', createdBy: 'u1' };
	db.insert(schema.note)
		.values({ id: 'n1', ...onLea, body: 'Cello' })
		.run();
	db.insert(schema.interaction)
		.values({ id: 'i1', ...onLea, kind: 'call', happenedAt: '2026-12-01' })
		.run();
	db.insert(schema.journalEntry)
		.values([
			{ id: 'j1', ...onLea, subjectKey: 'lea', body: 'Tea', entryDate: '2026-12-01' },
			{ id: 'j2', ...onLea, subjectKey: 'ben lea', body: 'Zoo', entryDate: '2026-12-02' }
		])
		.run();
	db.insert(schema.journalSubject).values({ journalEntryId: 'j2', contactId: 'ben' }).run();
	const image = {
		householdId: 'h1',
		mime: 'image/jpeg',
		width: 1,
		height: 1,
		filePath: 'a.jpg',
		thumbPath: 'a-t.jpg'
	};
	db.insert(schema.photo)
		.values([
			{ id: 'p1', ...onLea, ...image },
			{ id: 'p2', ...onLea, ...image, framingOf: 'p1' },
			{ id: 'p3', ...onLea, ...image, journalEntryId: 'j1' },
			{ id: 'p4', ...onLea, ...image, journalEntryId: 'j2' },
			{ id: 'p5', ...onLea, ...image, journalEntryId: 'j2' }
		])
		.run();
	db.insert(schema.importantDate)
		.values({ id: 'd1', contactId: 'lea', kind: 'custom', label: 'Name day', date: '--06-12' })
		.run();
	db.insert(schema.contactField)
		.values({ id: 'f1', contactId: 'lea', kind: 'phone', value: '079' })
		.run();
	db.insert(schema.home)
		.values({ id: 'home', householdId: 'h1', createdBy: 'u1', value: 'Lindenweg 4' })
		.run();
	db.insert(schema.homeMember)
		.values({ homeId: 'home', contactId: 'lea', createdBy: 'u1', createdAt: 1 })
		.run();
	const type = db
		.select()
		.from(schema.relationshipType)
		.all()
		.find((one) => one.key === 'friend')!;
	db.insert(schema.relationship)
		.values({
			id: 'r1',
			householdId: 'h1',
			createdBy: 'u1',
			typeId: type.id,
			fromContactId: 'lea',
			toContactId: 'ben'
		})
		.run();
	db.insert(schema.circle)
		.values({ id: 'k1', householdId: 'h1', createdBy: 'u1', name: 'Choir' })
		.run();
	db.insert(schema.circleMembership)
		.values({ id: 'm1', circleId: 'k1', contactId: 'lea', createdBy: 'u1' })
		.run();
	db.insert(schema.tag).values({ id: 't1', householdId: 'h1', name: 'bike' }).run();
	db.insert(schema.contactTag).values({ contactId: 'lea', tagId: 't1' }).run();
	db.insert(schema.gift)
		.values([
			{ id: 'g1', ...onLea, title: 'Kite', state: 'idea' },
			{ id: 'g2', ...onLea, title: 'Book', state: 'given' },
			{ id: 'g3', ...onLea, title: 'Tent', state: 'bought' }
		] as (typeof schema.gift.$inferInsert)[])
		.run();
	db.insert(schema.todo)
		.values({ id: 'todo', ...onLea, title: 'Call' })
		.run();
	db.insert(schema.activityIdea)
		.values({ id: 'plan', ...onLea, title: 'Zoo' })
		.run();
}

describe('standingsOf', () => {
	it('counts one of each kind, a home among the contact details and a framing not at all', async () => {
		fillLea();
		expect((await standings()).lea).toEqual({
			visibility: 'shared',
			createdAt: 7,
			counts: counted({
				moment: 1,
				sharedMoment: 1,
				note: 1,
				interaction: 1,
				photo: 2,
				sharedPhoto: 2,
				date: 1,
				field: 2,
				relationship: 1,
				circle: 1,
				tag: 1,
				gift: 2,
				giftIdea: 1,
				todo: 1,
				plan: 1
			})
		});
	});

	it('counts as lost no photo that a delete leaves behind with its moment', async () => {
		fillLea();
		const { photo: lost, sharedPhoto } = (await countsOf('lea'))!;
		await createDrizzleContactRepository(db).deleteDeletableBy(
			{ ...viewer, isAdmin: true },
			'lea',
			{
				...{ id: 'log', householdId: 'h1', actorId: 'u1', createdAt: 8 },
				event: {
					kind: 'contact.deleted',
					contactId: 'lea',
					displayName: 'Lea',
					visibility: 'shared'
				}
			}
		);
		const left = db.select({ id: schema.photo.id }).from(schema.photo).all();
		expect(left.map(({ id }) => id).toSorted()).toEqual(['p4', 'p5']);
		expect([lost, sharedPhoto]).toEqual([2, 2]);
	});

	it('counts for the other end a link and a moment they are in, too', async () => {
		fillLea();
		expect(await countsOf('ben')).toEqual(counted({ relationship: 1, sharedMoment: 1 }));
	});

	it('leaves out somebody the member does not see, and what is private to another', async () => {
		db.insert(schema.note)
			.values({
				id: 'n1',
				contactId: 'lea',
				createdBy: 'u1',
				body: 'Surprise party',
				visibility: 'private'
			})
			.run();
		expect(await countsOf('lea')).toEqual(counted({ note: 1 }));
		expect(await countsOf('lea', other)).toEqual(NO_RECORDS);
		expect(Object.keys(await standings(other)).toSorted()).toEqual(['ben', 'lea']);
		expect(Object.keys(await standings())).toContain('secret');
	});

	it('counts every table a merge moves, but for the ones named here', () => {
		const counted = [
			...['journal_entry', 'journal_subject', 'relationship', 'circle_membership', 'contact_tag'],
			...['home_member', 'contact_field', 'note', 'interaction', 'important_date', 'gift'],
			...['todo', 'activity_idea', 'photo']
		];
		// Somebody else's record that names them, or how a source knows them: no record of theirs.
		const leftOut = [
			...['note_mention', 'journal_mention', 'interaction_participant', 'gift_co_giver'],
			...['gift_occasion_person', 'immich_link', 'immich_ignore', 'contact_source_link'],
			// The household's log, and the account whose own person this is.
			...['activity_log', 'user']
		];
		const moved = new Set(MERGE_PLAN.map((step) => step.table));
		expect([...moved].filter((table) => ![...counted, ...leftOut].includes(table))).toEqual([]);
	});

	it('answers nobody for nobody asked', async () => {
		expect(await standings(viewer, [])).toEqual({});
	});
});
