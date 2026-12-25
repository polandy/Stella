import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { Database } from 'bun:sqlite';
import { drizzle, type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { withoutDerivedLinks } from '../../graph/model/graph-model';
import { inMemoryGraphSource } from '../../graph/model/in-memory-source';
import { buildEgoNetwork } from '../../graph/model/ego-network';
import { findConnectionPath } from '../../graph/model/connection-path';
import type { Viewer } from '../access/visibility';
import { secondParentOffer } from '../../relationships/multi-pick';
import { likelyCoParent } from '../../suggestions/rules/links';
import { exclusionFactsFrom } from '../domain/relationships/exclusions';
import { createDrizzleGraphRepository } from './graph-repository';
import { loadKinshipGraph } from './kinship-graph-read';
import * as schema from './schema';
import { seedRelationshipTypes } from './seed';
import { testDb } from '../testing/test-db';

// The same scoping as the rest of the app (docs/dev/04 §4.11): an edge only when both ends are visible.

const H = 'household-1';
const U1 = 'user-1';
const U2 = 'user-2';
const viewerU1: Viewer = { id: U1, householdId: H };
const viewerU2: Viewer = { id: U2, householdId: H };

let db: BunSQLiteDatabase<typeof schema>;
let sqlite: Database;

function seedContact(
	id: string,
	name: string,
	visibility: 'shared' | 'private' = 'shared',
	createdBy = U1
) {
	db.insert(schema.contact)
		.values({ id, householdId: H, createdBy, visibility, displayName: name })
		.run();
}
function rel(id: string, from: string, to: string, typeId: string) {
	db.insert(schema.relationship)
		.values({
			id,
			householdId: H,
			fromContactId: from,
			toContactId: to,
			typeId,
			parentKind: typeId === 'parent_child' ? 'biological' : null,
			createdBy: U1
		})
		.run();
}

beforeEach(() => {
	({ sqlite, db } = testDb());
	seedRelationshipTypes(db);
	db.insert(schema.household).values({ id: H, name: 'H' }).run();
	db.insert(schema.user)
		.values([
			{ id: U1, householdId: H, email: 'u1@x.test', name: 'One' },
			{ id: U2, householdId: H, email: 'u2@x.test', name: 'Two' }
		])
		.run();

	seedContact('mara', 'Mara');
	seedContact('jonas', 'Jonas');
	seedContact('lio', 'Lio');
	rel('r-partner', 'mara', 'jonas', 'partner');
	rel('r-child', 'mara', 'lio', 'parent_child');
});

describe('loadVisibleGraph', () => {
	it('returns all visible contacts as person nodes and relationships as typed edges', async () => {
		const graph = await createDrizzleGraphRepository(db).loadVisibleGraph(viewerU1);
		expect(new Set(graph.nodes.map((n) => n.id))).toEqual(new Set(['mara', 'jonas', 'lio']));
		expect(graph.nodes.every((n) => n.kind === 'person')).toBe(true);

		const child = graph.edges.find((e) => e.id === 'r-child');
		expect(child).toMatchObject({
			source: 'mara',
			target: 'lio',
			category: 'family',
			label: 'Parent of',
			typeKey: 'parent_child',
			directed: true
		});
		const partner = graph.edges.find((e) => e.id === 'r-partner');
		expect(partner).toMatchObject({ category: 'romantic', directed: false });
	});

	it('marks a link that has ended as former, and leaves a current one unmarked', async () => {
		db.update(schema.relationship)
			.set({ status: 'former' })
			.where(eq(schema.relationship.id, 'r-partner'))
			.run();

		const graph = await createDrizzleGraphRepository(db).loadVisibleGraph(viewerU1);

		expect(graph.edges.find((e) => e.id === 'r-partner')?.former).toBe(true);
		expect(graph.edges.find((e) => e.id === 'r-child')).not.toHaveProperty('former');
	});

	it("carries a parent link's kind other than biological, for the tree's stroke", async () => {
		const before = await createDrizzleGraphRepository(db).loadVisibleGraph(viewerU1);
		expect(before.edges.find((e) => e.id === 'r-child')).not.toHaveProperty('parentKind');

		db.update(schema.relationship)
			.set({ parentKind: 'foster' })
			.where(eq(schema.relationship.id, 'r-child'))
			.run();
		const graph = await createDrizzleGraphRepository(db).loadVisibleGraph(viewerU1);

		expect(graph.edges.find((e) => e.id === 'r-child')?.parentKind).toBe('foster');
		expect(graph.edges.find((e) => e.id === 'r-partner')).not.toHaveProperty('parentKind');
	});

	it('words each person’s role by the gender on record, and neutrally without one', async () => {
		db.update(schema.contact).set({ gender: 'female' }).where(eq(schema.contact.id, 'mara')).run();
		db.update(schema.contact).set({ gender: 'Male ' }).where(eq(schema.contact.id, 'jonas')).run();

		const graph = await createDrizzleGraphRepository(db).loadVisibleGraph(viewerU1);
		const wording = Object.fromEntries(graph.nodes.map((n) => [n.id, n.wording]));

		expect(wording).toEqual({ mara: 'female', jonas: 'male', lio: 'neutral' });
	});

	it('carries each person’s first name to name them by, and the full name without one', async () => {
		db.update(schema.contact)
			.set({ firstName: ' Mara ' })
			.where(eq(schema.contact.id, 'mara'))
			.run();
		db.update(schema.contact).set({ firstName: '' }).where(eq(schema.contact.id, 'jonas')).run();

		const graph = await createDrizzleGraphRepository(db).loadVisibleGraph(viewerU1);
		const short = Object.fromEntries(graph.nodes.map((n) => [n.id, n.shortName]));

		expect(short).toEqual({ mara: 'Mara', jonas: 'Jonas', lio: 'Lio' });
	});

	it('marks a private person the viewer may see, and leaves a shared one unmarked', async () => {
		seedContact('secret', 'Secret', 'private', U1);

		const graph = await createDrizzleGraphRepository(db).loadVisibleGraph(viewerU1);

		expect(graph.nodes.find((n) => n.id === 'secret')?.private).toBe(true);
		expect(graph.nodes.find((n) => n.id === 'mara')).not.toHaveProperty('private');
	});

	it('carries the years of birth and death that are on record, and no guessed one', async () => {
		const set = (id: string, values: Partial<typeof schema.contact.$inferInsert>) =>
			db.update(schema.contact).set(values).where(eq(schema.contact.id, id)).run();
		set('mara', { birthDate: '1938-04-02', isDeceased: 1, deathDate: '2019-11-30' });
		set('jonas', { birthDate: '1941', birthDatePrecision: 'year' });
		// A year worked out from an age, and a birthday without a year, say no year to print.
		set('lio', { birthDate: '1990', birthDatePrecision: 'age' });
		seedContact('ida', 'Ida');
		set('ida', { birthDate: '--05-12', birthDatePrecision: 'month_day' });

		const graph = await createDrizzleGraphRepository(db).loadVisibleGraph(viewerU1);
		const years = Object.fromEntries(
			graph.nodes.map((n) => [n.id, { born: n.born, died: n.died }])
		);

		expect(years).toEqual({
			mara: { born: 1938, died: 2019 },
			jonas: { born: 1941, died: undefined },
			lio: { born: undefined, died: undefined },
			ida: { born: undefined, died: undefined }
		});
	});

	it('excludes contacts the viewer cannot see and edges touching them', async () => {
		seedContact('secret', 'Secret', 'private', U1);
		rel('r-secret', 'mara', 'secret', 'friend');

		const forU2 = await createDrizzleGraphRepository(db).loadVisibleGraph(viewerU2);
		expect(forU2.nodes.some((n) => n.id === 'secret')).toBe(false);
		expect(forU2.edges.some((e) => e.id === 'r-secret')).toBe(false);

		const forU1 = await createDrizzleGraphRepository(db).loadVisibleGraph(viewerU1);
		expect(forU1.nodes.some((n) => n.id === 'secret')).toBe(true);
		expect(forU1.edges.some((e) => e.id === 'r-secret')).toBe(true);
	});

	it('feeds an in-memory source that the pure builders explore client-side', async () => {
		const graph = await createDrizzleGraphRepository(db).loadVisibleGraph(viewerU1);
		const source = inMemoryGraphSource(graph);

		const ego = await buildEgoNetwork(source, 'mara', 1);
		expect(new Set(ego.nodes.map((n) => n.id))).toEqual(new Set(['mara', 'jonas', 'lio']));

		// Path finding runs over stored links only, as the explorer does (docs/dev/02 §2.7).
		const path = await findConnectionPath(
			inMemoryGraphSource(withoutDerivedLinks(graph)),
			'jonas',
			'lio'
		);
		expect(path?.nodeIds).toEqual(['jonas', 'mara', 'lio']);
	});
});

describe('loadVisibleGraph — circles', () => {
	function seedCircle(
		id: string,
		name: string,
		visibility: 'shared' | 'private' = 'shared',
		createdBy = U1
	) {
		db.insert(schema.circle).values({ id, householdId: H, createdBy, visibility, name }).run();
	}
	function seedMembership(
		id: string,
		circleId: string,
		contactId: string,
		role: string | null = null
	) {
		db.insert(schema.circleMembership)
			.values({ id, circleId, contactId, role, createdBy: U1 })
			.run();
	}

	it('includes visible circles as circle nodes and memberships as edges', async () => {
		seedCircle('kegel', 'Kegelclub');
		seedMembership('m-mara', 'kegel', 'mara', 'captain');
		seedMembership('m-jonas', 'kegel', 'jonas');

		const graph = await createDrizzleGraphRepository(db).loadVisibleGraph(viewerU1);
		expect(graph.nodes.find((n) => n.id === 'kegel')).toMatchObject({
			kind: 'circle',
			label: 'Kegelclub'
		});
		const edge = graph.edges.find((e) => e.id === 'm-mara');
		expect(edge).toMatchObject({
			source: 'kegel',
			target: 'mara',
			kind: 'membership',
			label: 'captain'
		});

		const source = inMemoryGraphSource(graph);
		const path = await findConnectionPath(source, 'mara', 'jonas');
		// The point is the circle node exists and links both.
		expect(
			graph.edges
				.filter((e) => e.kind === 'membership')
				.map((e) => e.id)
				.sort()
		).toEqual(['m-jonas', 'm-mara']);
		expect(path).not.toBeNull();
	});

	it('marks a private circle its author sees', async () => {
		seedCircle('secret-club', 'Secret Club', 'private', U1);

		const graph = await createDrizzleGraphRepository(db).loadVisibleGraph(viewerU1);

		expect(graph.nodes.find((n) => n.id === 'secret-club')?.private).toBe(true);
	});

	it('excludes a private circle and its memberships from another member', async () => {
		seedCircle('secret-club', 'Secret Club', 'private', U1);
		seedMembership('m-secret', 'secret-club', 'mara');

		const forU2 = await createDrizzleGraphRepository(db).loadVisibleGraph(viewerU2);
		expect(forU2.nodes.some((n) => n.id === 'secret-club')).toBe(false);
		expect(forU2.edges.some((e) => e.id === 'm-secret')).toBe(false);
	});
});

// Derived kinship (docs/dev/02 §2.4.1) is inferred from the links the viewer may see, and no further.
describe('loadVisibleGraph — derived kinship', () => {
	beforeEach(() => {
		// Mara already parents Lio (see the outer setup); give Lio a grandmother and an aunt.
		seedContact('rosa', 'Rosa');
		seedContact('nina', 'Nina');
		rel('r-gran', 'rosa', 'mara', 'parent_child');
		rel('r-aunt', 'rosa', 'nina', 'parent_child');
	});

	it('adds the inferred relatives as derived kinship edges', async () => {
		const graph = await createDrizzleGraphRepository(db).loadVisibleGraph(viewerU1);
		const kinship = graph.edges.filter((e) => e.kind === 'kinship');

		// Lio's grandmother and aunt, plus Jonas's stepson, mother-in-law and sister-in-law; Mara gains her sister Nina.
		expect(kinship.map((e) => e.id).sort()).toEqual([
			'kin:jonas:lio',
			'kin:jonas:nina',
			'kin:jonas:rosa',
			'kin:lio:nina',
			'kin:lio:rosa',
			'kin:mara:nina'
		]);
		expect(kinship.find((e) => e.id === 'kin:lio:rosa')).toMatchObject({
			source: 'rosa',
			target: 'lio',
			kin: { term: 'grandparent', variant: 'neutral' },
			derived: true
		});
		// The stored links keep their own labels and are not duplicated by an inferred one.
		expect(graph.edges.find((e) => e.id === 'r-child')).toMatchObject({ kind: 'relationship' });
	});

	it('keeps an archived contact, because the kinship in between is read through them', async () => {
		// Archiving leaves the shape of the family (docs/dev/04 §4.9): drop Rosa and Mara and Nina stop being sisters, which is untrue.
		db.update(schema.contact)
			.set({ archivedAt: 1_700_000_000_000 })
			.where(eq(schema.contact.id, 'rosa'))
			.run();

		const graph = await createDrizzleGraphRepository(db).loadVisibleGraph(viewerU1);
		expect(graph.nodes.some((n) => n.id === 'rosa')).toBe(true);
		expect(graph.edges.some((e) => e.id === 'kin:mara:nina')).toBe(true);
		expect(graph.edges.some((e) => e.id === 'kin:lio:rosa')).toBe(true);
	});

	it('infers only from the links the viewer may see', async () => {
		seedContact('hidden', 'Hidden', 'private', U1); // U1's private child of Rosa
		rel('r-hidden', 'rosa', 'hidden', 'parent_child');

		const forOwner = await createDrizzleGraphRepository(db).loadVisibleGraph(viewerU1);
		expect(forOwner.edges.some((e) => e.id === 'kin:hidden:lio')).toBe(true); // aunt of Lio

		const forOther = await createDrizzleGraphRepository(db).loadVisibleGraph(viewerU2);
		expect(forOther.nodes.some((n) => n.id === 'hidden')).toBe(false);
		expect(forOther.edges.some((e) => e.id.includes('hidden'))).toBe(false);
		// The visible part of the family is still derived for U2 — this is scoping, not silence.
		expect(forOther.edges.some((e) => e.id === 'kin:lio:rosa')).toBe(true);
	});
});

describe('loadVisibleGraphWithKinship', () => {
	beforeEach(() => {
		// Every case the two readings must agree on: an archived grandmother, a private relative, a former and a widowed partnership, a recorded gender.
		seedContact('rosa', 'Rosa');
		seedContact('nina', 'Nina');
		seedContact('hidden', 'Hidden', 'private', U1);
		seedContact('ex', 'Ex');
		rel('r-gran', 'rosa', 'mara', 'parent_child');
		rel('r-aunt', 'rosa', 'nina', 'parent_child');
		rel('r-hidden', 'rosa', 'hidden', 'parent_child');
		rel('r-ex', 'jonas', 'ex', 'spouse');
		seedContact('late', 'Late');
		rel('r-late', 'nina', 'late', 'spouse');
		db.update(schema.contact)
			.set({ isDeceased: 1, deathDate: '2021-03-03' })
			.where(eq(schema.contact.id, 'late'))
			.run();
		db.update(schema.relationship)
			.set({ status: 'former' })
			.where(eq(schema.relationship.id, 'r-ex'))
			.run();
		db.update(schema.contact)
			.set({ archivedAt: 1_700_000_000_000 })
			.where(eq(schema.contact.id, 'rosa'))
			.run();
		db.update(schema.contact).set({ gender: 'female' }).where(eq(schema.contact.id, 'nina')).run();
	});

	for (const [who, viewer] of [
		['the owner of the private relative', viewerU1],
		['another member', viewerU2]
	] as const) {
		it(`is the explorer's graph and the kinship engine's input at once, for ${who}`, async () => {
			const both = await createDrizzleGraphRepository(db).loadVisibleGraphWithKinship(viewer);

			expect(both.graph).toEqual(await createDrizzleGraphRepository(db).loadVisibleGraph(viewer));
			expect(both.kinship).toEqual(loadKinshipGraph(db, viewer));
		});
	}

	it('derives on through a partnership marked former on the day of death', async () => {
		db.update(schema.relationship)
			.set({ status: 'former', untilDate: '2021-03-03' })
			.where(eq(schema.relationship.id, 'r-late'))
			.run();

		const both = await createDrizzleGraphRepository(db).loadVisibleGraphWithKinship(viewerU1);
		expect(both.kinship.partnerEdges).toContainEqual({
			a: 'nina',
			b: 'late',
			former: false,
			sinceDate: null,
			widowed: true,
			endDay: '2021-03-03'
		});
		// Rosa stays the late husband's mother-in-law on the map.
		expect(both.graph.edges.map((edge) => edge.id)).toContain('kin:late:rosa');
	});

	it('reads the people and their links once for both', async () => {
		const sent: string[] = [];
		const watched = Object.create(sqlite) as typeof sqlite;
		watched.prepare = ((sql: string) => {
			sent.push(sql);
			return sqlite.prepare(sql);
		}) as typeof sqlite.prepare;

		await createDrizzleGraphRepository(drizzle(watched, { schema })).loadVisibleGraphWithKinship(
			viewerU1
		);

		expect(sent).toHaveLength(4);
	});

	// Rule L3 (docs/dev/02 §2.4.1) reads these here too, besides `kinship-graph-read.ts`; both must carry the values, not just agree on `null`.
	it('carries the birth dates and the day a partnership began', async () => {
		db.update(schema.contact)
			.set({ birthDate: '2015-05-20' })
			.where(eq(schema.contact.id, 'lio'))
			.run();
		db.update(schema.relationship)
			.set({ sinceDate: '2009-06-13' })
			.where(eq(schema.relationship.id, 'r-partner'))
			.run();

		const both = await createDrizzleGraphRepository(db).loadVisibleGraphWithKinship(viewerU1);
		expect(both.kinship.people.find((p) => p.id === 'lio')?.birthDate).toBe('2015-05-20');
		expect(both.kinship.people.find((p) => p.id === 'mara')?.birthDate).toBeNull();
		expect(both.kinship.partnerEdges).toContainEqual({
			a: 'mara',
			b: 'jonas',
			former: false,
			sinceDate: '2009-06-13'
		});
		expect(both.kinship).toEqual(loadKinshipGraph(db, viewerU1));
	});
});

describe('a partnership that a death ended', () => {
	const repo = () => createDrizzleGraphRepository(db);
	const die = (id: string, deathDate: string | null = null) =>
		db
			.update(schema.contact)
			.set({ isDeceased: 1, deathDate })
			.where(eq(schema.contact.id, id))
			.run();
	const tie = (id: string, set: Partial<typeof schema.relationship.$inferInsert>) =>
		db.update(schema.relationship).set(set).where(eq(schema.relationship.id, id)).run();
	const edge = async (id: string, viewer = viewerU1) =>
		(await repo().loadVisibleGraph(viewer)).edges.find((e) => e.id === id);

	it('marks a current partnership widowed once either end has died', async () => {
		expect(await edge('r-partner')).not.toHaveProperty('widowed');
		die('jonas');

		const late = await edge('r-partner');

		expect(late?.widowed).toBe(true);
		expect(late).not.toHaveProperty('former');
	});

	it('reads a former tie ended on the death day as widowed, not former', async () => {
		die('mara', '2021-03-03');
		tie('r-partner', { status: 'former', untilDate: '2021-03-03' });

		const late = await edge('r-partner');

		expect(late?.widowed).toBe(true);
		expect(late).not.toHaveProperty('former');
	});

	it('leaves a tie that ended before the death former', async () => {
		die('mara', '2021-03-03');
		tie('r-partner', { status: 'former', untilDate: '2019-01-01' });

		const ex = await edge('r-partner');

		expect(ex?.former).toBe(true);
		expect(ex).not.toHaveProperty('widowed');
	});

	it('leaves other kinds of tie alone', async () => {
		die('mara');

		expect(await edge('r-child')).not.toHaveProperty('widowed');
	});

	it('says nothing of a partner the viewer may not see', async () => {
		seedContact('secret', 'Secret', 'private', U1);
		rel('r-secret', 'jonas', 'secret', 'spouse');
		die('secret');

		expect(await edge('r-secret', viewerU2)).toBeUndefined();
		expect(await edge('r-partner', viewerU2)).not.toHaveProperty('widowed');
		expect((await edge('r-secret'))?.widowed).toBe(true);
	});

	const birthdayRow = (id: string, date: string, updatedAt = 1) =>
		db
			.insert(schema.importantDate)
			.values({ id, contactId: 'lio', kind: 'birthday', date, createdAt: 1, updatedAt })
			.run();
	const profileBirthDate = (birthDate: string) =>
		db.update(schema.contact).set({ birthDate }).where(eq(schema.contact.id, 'lio')).run();
	/** Lio's birth date as each of the two kinship reads gives it. */
	const lioBorn = async () => {
		const drawn = await createDrizzleGraphRepository(db).loadVisibleGraphWithKinship(viewerU1);
		return [drawn.kinship, loadKinshipGraph(db, viewerU1)].map(
			(graph) => graph.people.find((p) => p.id === 'lio')?.birthDate
		);
	};

	it('reads a birthday that is only a date row', async () => {
		birthdayRow('d-1', '2015-05-20');
		expect(await lioBorn()).toEqual(['2015-05-20', '2015-05-20']);
	});

	it('lets a birthday row override the profile, the latest one first', async () => {
		profileBirthDate('2010-01-01');
		birthdayRow('d-1', '2014-03-03', 1);
		birthdayRow('d-2', '2015-05-20', 2);
		expect(await lioBorn()).toEqual(['2015-05-20', '2015-05-20']);
	});

	it('keeps the profile’s year beside a birthday row without one', async () => {
		profileBirthDate('2015');
		birthdayRow('d-1', '--05-20');
		expect(await lioBorn()).toEqual(['2015', '2015']);
	});

	it('offers no late partner for a child whose birthday row is dated after the death', async () => {
		db.update(schema.contact)
			.set({ isDeceased: 1, deathDate: '2014-01-01' })
			.where(eq(schema.contact.id, 'jonas'))
			.run();
		const offered = async () => {
			const kinship = loadKinshipGraph(db, viewerU1);
			const form = secondParentOffer({
				choice: { type: { key: 'parent_child' }, side: 'reverse' },
				pickedIds: ['mara'],
				child: { id: 'lio' },
				facts: exclusionFactsFrom(kinship, [], 'lio'),
				isRefused: () => false,
				canOffer: () => true
			});
			return [likelyCoParent(kinship, 'mara', 'lio'), form?.partnerId ?? null];
		};
		expect(await offered()).toEqual(['jonas', 'jonas']);
		birthdayRow('d-1', '2015-05-20');
		expect(await offered()).toEqual([null, null]);
	});

	it('takes no other kind of date, nor another person’s birthday, for a birth date', async () => {
		db.insert(schema.importantDate)
			.values([
				{
					id: 'd-1',
					contactId: 'lio',
					kind: 'anniversary',
					date: '2015-05-20',
					createdAt: 1,
					updatedAt: 1
				},
				{
					id: 'd-2',
					contactId: 'mara',
					kind: 'birthday',
					date: '1980-01-01',
					createdAt: 1,
					updatedAt: 1
				}
			])
			.run();
		expect(await lioBorn()).toEqual([null, null]);
	});
});
