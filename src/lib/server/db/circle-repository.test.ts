import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { Viewer } from '../access/visibility';
import { addMember, setMembersRole } from '../domain/circles/members';
import {
	createCircle,
	joinCircleByName,
	type CircleDeps,
	type MemberRoleDeps
} from '../domain/circles/circles';
import type { CircleMembershipReads } from '../domain/circles/memberships';
import { createDrizzleCircleMembershipReads } from './circle-membership-reads';
import { createDrizzleCircleNestingReads } from './circle-nesting-reads';
import { createDrizzleCircleRepository } from './circle-repository';
import * as schema from './schema';
import { testDb } from '../testing/test-db';

const H = 'household-1';
const U1 = 'user-1';
const U2 = 'user-2';
const viewerU1: Viewer = { id: U1, householdId: H };
const viewerU2: Viewer = { id: U2, householdId: H };

let db: BunSQLiteDatabase<typeof schema>;
let deps: CircleDeps;
/** The read model, to see what the writes left behind. */
let memberships: CircleMembershipReads;
let roleDeps: MemberRoleDeps;
const NOW = 1_700_000_000_000;
let seq = 0;

function seedContact(id: string, visibility: 'shared' | 'private' = 'shared', createdBy = U1) {
	db.insert(schema.contact)
		.values({ id, householdId: H, createdBy, visibility, displayName: id })
		.run();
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
	seq = 0;
	deps = {
		circles: createDrizzleCircleRepository(db),
		ids: { next: () => `id-${seq++}` },
		clock: { now: () => NOW }
	};
	memberships = createDrizzleCircleMembershipReads(db);
	roleDeps = { circles: deps.circles, memberships, clock: deps.clock };
});

const creatorU1 = { userId: U1, householdId: H, defaultVisibility: 'shared' as const };

describe('createCircle + findByNameVisibleTo', () => {
	it('creates and finds a circle case-insensitively', async () => {
		await createCircle(deps, creatorU1, { name: 'Kegelclub Bühl', kind: 'club', color: 'mauve' });
		const found = await deps.circles.findByNameVisibleTo(viewerU1, 'kegelclub bühl');
		expect(found).toMatchObject({ name: 'Kegelclub Bühl', kind: 'club', color: 'mauve' });
	});

	it('finds a circle whose name starts with a capital umlaut, however it is typed', async () => {
		const id = await createCircle(deps, creatorU1, { name: 'Ärzte' });
		for (const typed of ['Ärzte', 'ärzte', 'ÄRZTE']) {
			expect((await deps.circles.findByNameVisibleTo(viewerU1, typed))?.id).toBe(id);
		}
		expect(await deps.circles.findByNameVisibleTo(viewerU1, 'Arzte')).toBeNull();
	});

	it('joins a second person to the circle Ärzte that is there, making no second one', async () => {
		seedContact('mara');
		seedContact('jonas');
		const first = await joinCircleByName(deps, creatorU1, 'mara', 'Ärzte');
		expect(await joinCircleByName(deps, creatorU1, 'jonas', 'Ärzte')).toBe(first);
		expect(db.select({ id: schema.circle.id }).from(schema.circle).all()).toEqual([{ id: first }]);
	});

	it('takes the exact spelling among circles that differ only in case, else the oldest', async () => {
		const at = (now: number) => ({ ...deps, clock: { now: () => now } });
		await createCircle(at(NOW + 2), creatorU1, { name: 'ÄRZTE' });
		const oldest = await createCircle(at(NOW), creatorU1, { name: 'ärzte' });
		const exact = await createCircle(at(NOW + 1), creatorU1, { name: 'Ärzte' });
		const find = async (name: string) =>
			(await deps.circles.findByNameVisibleTo(viewerU1, name))?.id;
		expect(await find('Ärzte')).toBe(exact);
		expect(await find('äRZTE')).toBe(oldest);
	});

	it('does not find a private circle owned by someone else', async () => {
		await createCircle(deps, { ...creatorU1, defaultVisibility: 'private' }, { name: 'Secret' });
		expect(await deps.circles.findByNameVisibleTo(viewerU2, 'Secret')).toBeNull();
		expect(await deps.circles.findByNameVisibleTo(viewerU1, 'Secret')).not.toBeNull();
	});

	it('passes over a private circle of someone else for a shared one of that name', async () => {
		await createCircle(deps, { ...creatorU1, defaultVisibility: 'private' }, { name: 'Ärzte' });
		const shared = await createCircle(deps, creatorU1, { name: 'ärzte' });
		expect((await deps.circles.findByNameVisibleTo(viewerU2, 'Ärzte'))?.id).toBe(shared);
	});
});

describe('memberships', () => {
	beforeEach(() => {
		seedContact('mara');
		seedContact('jonas');
	});

	it('adds idempotently, lists members, and removes', async () => {
		const id = await createCircle(deps, creatorU1, { name: 'Club' });
		await addMember(deps, creatorU1, id, 'mara', 'captain');
		await addMember(deps, creatorU1, id, 'mara'); // idempotent
		await addMember(deps, creatorU1, id, 'jonas');

		let members = await memberships.listMembersVisibleTo(viewerU1, id);
		expect(members.map((m) => m.contactId).sort()).toEqual(['jonas', 'mara']);
		expect(members.find((m) => m.contactId === 'mara')?.role).toBe('captain');

		await deps.circles.removeMembership(id, 'jonas');
		members = await memberships.listMembersVisibleTo(viewerU1, id);
		expect(members.map((m) => m.contactId)).toEqual(['mara']);
	});

	it('re-roles the chosen members in one go and leaves everyone else alone', async () => {
		seedContact('ida');
		seedContact('outsider');
		const id = await createCircle(deps, creatorU1, { name: 'Choir' });
		await addMember(deps, creatorU1, id, 'mara', 'alto');
		await addMember(deps, creatorU1, id, 'jonas', 'alto');
		await addMember(deps, creatorU1, id, 'ida', 'bass');

		// `outsider` is not in the circle: naming them must not make them join.
		await setMembersRole(roleDeps, viewerU1, id, ['mara', 'jonas', 'outsider'], ' tenor ');

		const roles = Object.fromEntries(
			(await memberships.listMembersVisibleTo(viewerU1, id)).map((m) => [m.contactId, m.role])
		);
		expect(roles).toEqual({ mara: 'tenor', jonas: 'tenor', ida: 'bass' });
	});

	it('clears the role of the chosen members when the new role is blank', async () => {
		const id = await createCircle(deps, creatorU1, { name: 'Choir' });
		await addMember(deps, creatorU1, id, 'mara', 'alto');
		await setMembersRole(roleDeps, viewerU1, id, ['mara'], '');
		const [mara] = await memberships.listMembersVisibleTo(viewerU1, id);
		expect(mara.role).toBeNull();
	});

	it('does not touch a same-named member of another circle', async () => {
		const choir = await createCircle(deps, creatorU1, { name: 'Choir' });
		const club = await createCircle(deps, creatorU1, { name: 'Club' });
		await addMember(deps, creatorU1, choir, 'mara', 'alto');
		await addMember(deps, creatorU1, club, 'mara', 'captain');
		await setMembersRole(roleDeps, viewerU1, choir, ['mara'], 'tenor');
		const [inClub] = await memberships.listMembersVisibleTo(viewerU1, club);
		expect(inClub.role).toBe('captain');
	});
});

// The skip has to happen inside the one transaction: deciding outside would let a concurrent join slip in between check and insert.
describe('addMemberships', () => {
	it('inserts every new member in one go', async () => {
		const id = await createCircle(deps, creatorU1, { name: 'Team' });
		seedContact('mara');
		seedContact('jonas');

		await deps.circles.addMemberships([
			{
				id: 'm1',
				circleId: id,
				contactId: 'mara',
				role: 'coach',
				createdBy: U1,
				createdAt: NOW,
				updatedAt: NOW
			},
			{
				id: 'm2',
				circleId: id,
				contactId: 'jonas',
				role: 'coach',
				createdBy: U1,
				createdAt: NOW,
				updatedAt: NOW
			}
		]);

		const members = await memberships.listMembersVisibleTo(viewerU1, id);
		expect(members.map((m) => m.contactId).sort()).toEqual(['jonas', 'mara']);
		expect(members.every((m) => m.role === 'coach')).toBe(true);
	});

	it('skips a contact already in the circle without touching the role they joined with', async () => {
		const id = await createCircle(deps, creatorU1, { name: 'Team' });
		seedContact('mara');
		seedContact('jonas');
		await addMember(deps, creatorU1, id, 'mara', 'captain');

		await deps.circles.addMemberships([
			{
				id: 'm1',
				circleId: id,
				contactId: 'mara',
				role: 'coach',
				createdBy: U1,
				createdAt: NOW,
				updatedAt: NOW
			},
			{
				id: 'm2',
				circleId: id,
				contactId: 'jonas',
				role: 'coach',
				createdBy: U1,
				createdAt: NOW,
				updatedAt: NOW
			}
		]);

		// Only jonas is new — and jonas landing is the positive control for mara being skipped.
		const members = await memberships.listMembersVisibleTo(viewerU1, id);
		expect(members).toHaveLength(2);
		expect(members.find((m) => m.contactId === 'mara')?.role).toBe('captain');
		expect(members.find((m) => m.contactId === 'jonas')?.role).toBe('coach');
	});

	it('joins a contact named twice in the same batch only once', async () => {
		const id = await createCircle(deps, creatorU1, { name: 'Team' });
		seedContact('mara');

		// The skip runs per row inside the transaction, so it sees the row the batch just wrote.
		await deps.circles.addMemberships([
			{
				id: 'm1',
				circleId: id,
				contactId: 'mara',
				role: 'coach',
				createdBy: U1,
				createdAt: NOW,
				updatedAt: NOW
			},
			{
				id: 'm2',
				circleId: id,
				contactId: 'mara',
				role: 'coach',
				createdBy: U1,
				createdAt: NOW,
				updatedAt: NOW
			}
		]);

		expect(await memberships.listMembersVisibleTo(viewerU1, id)).toHaveLength(1);
	});

	it('writes nothing at all when one row in the batch fails', async () => {
		const id = await createCircle(deps, creatorU1, { name: 'Team' });
		seedContact('mara');

		// 'ghost' has no contact row, so the FK rejects it and the whole transaction rolls back.
		expect(
			deps.circles.addMemberships([
				{
					id: 'm1',
					circleId: id,
					contactId: 'mara',
					role: 'coach',
					createdBy: U1,
					createdAt: NOW,
					updatedAt: NOW
				},
				{
					id: 'm2',
					circleId: id,
					contactId: 'ghost',
					role: 'coach',
					createdBy: U1,
					createdAt: NOW,
					updatedAt: NOW
				}
			])
		).rejects.toThrow();

		expect(await memberships.listMembersVisibleTo(viewerU1, id)).toEqual([]);
	});
});

describe('renameRole', () => {
	function seedPhoto(id: string, circleId: string, circleRole: string | null) {
		db.insert(schema.photo)
			.values({
				id,
				householdId: H,
				circleId,
				circleRole,
				createdBy: U1,
				filePath: `${id}.jpg`,
				thumbPath: `${id}_t.jpg`,
				mime: 'image/jpeg'
			})
			.run();
	}
	const photoRole = (id: string) =>
		db
			.select({ role: schema.photo.circleRole })
			.from(schema.photo)
			.where(eq(schema.photo.id, id))
			.get()?.role;

	it('renames the chosen memberships and photos of this circle, and nothing of another', async () => {
		seedContact('mara');
		seedContact('jonas');
		const klasse = await createCircle(deps, creatorU1, { name: 'Class 1b' });
		const club = await createCircle(deps, creatorU1, { name: 'Club' });
		await addMember(deps, creatorU1, klasse, 'mara', 'Teacher');
		await addMember(deps, creatorU1, klasse, 'jonas', 'Pupil');
		await addMember(deps, creatorU1, club, 'mara', 'Teacher');
		seedPhoto('class-photo', klasse, 'Teacher');
		seedPhoto('club-photo', club, 'Teacher');

		// The ids name the club's photo and member too: the circle bounds the write, not the ids.
		await deps.circles.renameRole({
			circleId: klasse,
			contactIds: ['mara'],
			photoIds: ['class-photo', 'club-photo'],
			role: 'Class teacher',
			updatedAt: NOW + 1
		});

		const roles = async (circleId: string) =>
			Object.fromEntries(
				(await memberships.listMembersVisibleTo(viewerU1, circleId)).map((m) => [
					m.contactId,
					m.role
				])
			);
		expect(await roles(klasse)).toEqual({ mara: 'Class teacher', jonas: 'Pupil' });
		expect(photoRole('class-photo')).toBe('Class teacher');
		expect(await roles(club)).toEqual({ mara: 'Teacher' });
		expect(photoRole('club-photo')).toBe('Teacher');
	});
});

describe('update', () => {
	const details = {
		name: 'Class 2B',
		description: 'Primarschule Längenfeld',
		kind: 'class' as const,
		color: 'mauve' as const,
		startDate: '2026-08-17',
		endDate: '2027-07-02'
	};

	it('changes every detail and the stamp, and keeps who made it and who sees it', async () => {
		const id = await createCircle(deps, creatorU1, { name: 'Class 1B', kind: 'school' });
		expect(await deps.circles.update(viewerU2, id, details, NOW + 5)).toBe(true);
		expect(await deps.circles.getVisibleTo(viewerU1, id)).toEqual({
			id,
			householdId: H,
			createdBy: U1,
			visibility: 'shared',
			...details
		});
		const [row] = db
			.select({ updatedAt: schema.circle.updatedAt })
			.from(schema.circle)
			.where(eq(schema.circle.id, id))
			.all();
		expect(row.updatedAt).toBe(NOW + 5);
	});

	it('leaves a circle the viewer cannot see alone, and says so', async () => {
		const id = await createCircle(
			deps,
			{ ...creatorU1, defaultVisibility: 'private' },
			{
				name: 'Secret'
			}
		);
		expect(await deps.circles.update(viewerU2, id, details, NOW + 5)).toBe(false);
		expect((await deps.circles.getVisibleTo(viewerU1, id))?.name).toBe('Secret');
	});

	it('answers false for a circle that is not there', async () => {
		expect(await deps.circles.update(viewerU1, 'gone', details, NOW)).toBe(false);
	});
});

describe('setParent + the nesting read', () => {
	const parentOf = (id: string) =>
		db
			.select({ parent: schema.circle.parentCircleId, updatedAt: schema.circle.updatedAt })
			.from(schema.circle)
			.where(eq(schema.circle.id, id))
			.get();

	it('creates a circle under its parent, and moves it out and back', async () => {
		const school = await createCircle(deps, creatorU1, { name: 'School' });
		const klass = await createCircle(deps, creatorU1, { name: 'Class', parentId: school });
		expect(parentOf(klass)?.parent).toBe(school);

		expect(await deps.circles.setParent(viewerU2, klass, null, NOW + 5)).toBe(true);
		expect(parentOf(klass)).toEqual({ parent: null, updatedAt: NOW + 5 });
		expect(await deps.circles.setParent(viewerU2, klass, school, NOW + 6)).toBe(true);
		expect(parentOf(klass)?.parent).toBe(school);
	});

	it('leaves a circle the viewer cannot see alone, and says so', async () => {
		const school = await createCircle(deps, creatorU1, { name: 'School' });
		const secret = await createCircle(
			deps,
			{ ...creatorU1, defaultVisibility: 'private' },
			{ name: 'Secret' }
		);
		expect(await deps.circles.setParent(viewerU2, secret, school, NOW + 5)).toBe(false);
		expect(parentOf(secret)?.parent).toBeNull();
		expect(await deps.circles.setParent(viewerU1, 'gone', school, NOW)).toBe(false);
	});

	it('reads the whole household nesting, private circles of others included', async () => {
		const school = await createCircle(deps, creatorU1, { name: 'School' });
		const secret = await createCircle(
			deps,
			{ ...creatorU1, defaultVisibility: 'private' },
			{ name: 'Secret', parentId: school }
		);
		const inner = await createCircle(deps, creatorU1, { name: 'Inner', parentId: secret });
		const nesting = createDrizzleCircleNestingReads(db);
		expect(await nesting.parentsInHouseholdOf(viewerU2)).toEqual(
			new Map([
				[school, null],
				[secret, school],
				[inner, secret]
			])
		);
		// Another household's circles are no part of it.
		expect(await nesting.parentsInHouseholdOf({ id: U2, householdId: 'other' })).toEqual(new Map());
	});
});
