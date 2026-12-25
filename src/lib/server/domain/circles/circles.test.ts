import { describe, expect, it } from 'bun:test';
import {
	circleRepositoryWith,
	fixedClock,
	inMemoryCircleMemberships,
	membership,
	sequentialIds,
	someCircle
} from '../testing';
import { BlankCircleNameError } from './circle-details';
import { CircleParentGoneError } from './nesting';
import { addMember, addMembers, removeMember, setMembersRole } from './members';
import {
	CIRCLE_COLORS,
	createCircle,
	joinCircleByName,
	resolveCircleColor,
	resolveCircleKind,
	suggestCircleColor,
	type Circle,
	type CircleDeps,
	type MemberView,
	type NewCircle,
	type NewMembership
} from './circles';
import { CircleGoneError } from './circle-details';
import { groupMembersByRole, suggestRoles } from './role-groups';

describe('resolveCircleKind / resolveCircleColor', () => {
	it('defaults blanks and validates known values', () => {
		expect(resolveCircleKind(undefined)).toBe('other');
		expect(resolveCircleKind('club')).toBe('club');
		expect(resolveCircleColor('')).toBe('blue');
		expect(resolveCircleColor('mauve')).toBe('mauve');
	});
	it('rejects unknown values', () => {
		expect(() => resolveCircleKind('cabal')).toThrow();
		expect(() => resolveCircleColor('chartreuse')).toThrow();
	});
});

const NOW = 1_700_000_000_000;
const clock = fixedClock(NOW);
const creator = { userId: 'u1', householdId: 'h1', defaultVisibility: 'shared' as const };
const viewer = { id: 'u1', householdId: 'h1' };

/** Records the repository's writes; who is in the circle comes from `inMemoryCircleMemberships`. */
function fakeRepo(existing: Circle | null = null) {
	const inserted: NewCircle[] = [];
	const memberships: NewMembership[] = [];
	const roleChanges: Array<{
		circleId: string;
		contactIds: string[];
		role: string | null;
		at: number;
	}> = [];
	let exists = false;
	// Per-contact membership, for picks that mix people already in the circle with new ones.
	const existingMembers = new Set<string>();
	const repo = circleRepositoryWith({
		insert: async (c) => void inserted.push(c),
		findByNameVisibleTo: async () => existing,
		addMemberships: async (batch) => {
			// Mirrors the adapter: skip whoever is already a member, insert the rest.
			const fresh = batch.filter((m) => !exists && !existingMembers.has(m.contactId));
			memberships.push(...fresh);
			fresh.forEach((m) => existingMembers.add(m.contactId));
		},
		setRoles: async (circleId, contactIds, role, at) =>
			void roleChanges.push({ circleId, contactIds: [...contactIds], role, at })
	});
	return {
		repo,
		inserted,
		memberships,
		roleChanges,
		setExists: (v: boolean) => (exists = v),
		setExistingMembers: (ids: string[]) => ids.forEach((id) => existingMembers.add(id))
	};
}

/** The deps `setMembersRole` takes, with `visible` the members the viewer may see in the circle. */
const roleDeps = (f: ReturnType<typeof fakeRepo>, visible: string[]) => ({
	circles: f.repo,
	memberships: inMemoryCircleMemberships(visible.map((id) => membership('circle-1', id))),
	clock
});

describe('createCircle', () => {
	it('creates a circle with normalised kind/colour and defaulted visibility', async () => {
		const f = fakeRepo();
		const deps: CircleDeps = { circles: f.repo, ids: sequentialIds('circle-1'), clock };
		const id = await createCircle(deps, creator, { name: '  Kegelclub  ', kind: 'club' });
		expect(id).toBe('circle-1');
		expect(f.inserted[0]).toMatchObject({
			id: 'circle-1',
			name: 'Kegelclub',
			kind: 'club',
			color: 'blue',
			visibility: 'shared',
			householdId: 'h1',
			createdBy: 'u1'
		});
	});

	it('rejects a blank name', async () => {
		const f = fakeRepo();
		const deps: CircleDeps = { circles: f.repo, ids: sequentialIds('x'), clock };
		await expect(createCircle(deps, creator, { name: '   ' })).rejects.toThrow();
	});

	it('stands on its own unless a parent is chosen', async () => {
		const f = fakeRepo();
		const deps: CircleDeps = { circles: f.repo, ids: sequentialIds('circle-1'), clock };
		await createCircle(deps, creator, { name: 'Choir' });
		expect(f.inserted[0].parentCircleId).toBeNull();
	});

	it('goes under a parent the creator sees', async () => {
		const inserted: NewCircle[] = [];
		const circles = circleRepositoryWith({
			getVisibleTo: async (_viewer, id) => (id === 'school' ? someCircle(id, 'School') : null),
			insert: async (c) => void inserted.push(c)
		});
		const deps: CircleDeps = { circles, ids: sequentialIds('class'), clock };
		await createCircle(deps, creator, { name: 'Class 3a', kind: 'class', parentId: 'school' });
		expect(inserted[0]).toMatchObject({ id: 'class', parentCircleId: 'school' });
	});

	it('refuses a parent the creator cannot see, inserting nothing', async () => {
		const inserted: NewCircle[] = [];
		const circles = circleRepositoryWith({
			getVisibleTo: async () => null,
			insert: async (c) => void inserted.push(c)
		});
		const deps: CircleDeps = { circles, ids: sequentialIds('class'), clock };
		await expect(
			createCircle(deps, creator, { name: 'Class 3a', parentId: 'secret' })
		).rejects.toThrow(CircleParentGoneError);
		expect(inserted).toEqual([]);
	});
});

describe('joinCircleByName', () => {
	it('reuses an existing circle of that name', async () => {
		const existing: Circle = {
			id: 'circle-existing',
			householdId: 'h1',
			createdBy: 'u1',
			visibility: 'shared',
			name: 'Kegelclub',
			description: null,
			kind: 'club',
			color: 'blue',
			startDate: null,
			endDate: null
		};
		const f = fakeRepo(existing);
		const deps: CircleDeps = { circles: f.repo, ids: sequentialIds('membership-1'), clock };
		const id = await joinCircleByName(deps, creator, 'mara', 'Kegelclub', 'member');
		expect(id).toBe('circle-existing');
		expect(f.inserted).toHaveLength(0); // not re-created
		expect(f.memberships[0]).toMatchObject({
			circleId: 'circle-existing',
			contactId: 'mara',
			role: 'member'
		});
	});

	it('creates the circle when none exists', async () => {
		const f = fakeRepo(null);
		const deps: CircleDeps = {
			circles: f.repo,
			ids: sequentialIds('circle-1', 'membership-1'),
			clock
		};
		const id = await joinCircleByName(deps, creator, 'mara', 'Ski Course');
		expect(id).toBe('circle-1');
		expect(f.inserted[0]).toMatchObject({ name: 'Ski Course' });
		expect(f.memberships[0]).toMatchObject({ circleId: 'circle-1', contactId: 'mara' });
	});

	it('joins the circle chosen by its id, and makes none where it is gone', async () => {
		const chosen = { id: 'circle-chosen' } as Circle;
		const found = fakeRepo(null);
		const repo = {
			...found.repo,
			getVisibleTo: async (_viewer: unknown, id: string) => (id === 'circle-chosen' ? chosen : null)
		};
		const deps: CircleDeps = { circles: repo, ids: sequentialIds('membership-1'), clock };
		expect(await joinCircleByName(deps, creator, 'mara', 'Chor', null, 'circle-chosen')).toBe(
			'circle-chosen'
		);
		await expect(
			joinCircleByName(deps, creator, 'mara', 'Chor', null, 'circle-gone')
		).rejects.toBeInstanceOf(CircleGoneError);
		expect(found.inserted).toEqual([]);
		expect(found.memberships.map((m) => m.circleId)).toEqual(['circle-chosen']);
	});

	it('refuses a blank name, as a phrase the reader can be shown', async () => {
		const f = fakeRepo(null);
		const deps: CircleDeps = { circles: f.repo, ids: sequentialIds('circle-1'), clock };
		await expect(joinCircleByName(deps, creator, 'mara', '   ')).rejects.toBeInstanceOf(
			BlankCircleNameError
		);
		expect(f.inserted).toHaveLength(0);
	});
});

describe('suggestCircleColor', () => {
	it('never suggests an already-used colour while any remain', () => {
		const used = CIRCLE_COLORS.slice(0, CIRCLE_COLORS.length - 1); // all but the last
		expect(suggestCircleColor(used, () => 0)).toBe(CIRCLE_COLORS[CIRCLE_COLORS.length - 1]);
	});

	it('picks from the free colours deterministically with an injected rng', () => {
		// none used → first colour when rng returns 0
		expect(suggestCircleColor([], () => 0)).toBe(CIRCLE_COLORS[0]);
	});

	it('falls back to any colour when all are used', () => {
		const c = suggestCircleColor(CIRCLE_COLORS, () => 0);
		expect(CIRCLE_COLORS).toContain(c);
	});
});

describe('addMember', () => {
	it('is idempotent when the membership already exists', async () => {
		const f = fakeRepo();
		f.setExists(true);
		const deps: CircleDeps = { circles: f.repo, ids: sequentialIds('m1'), clock };
		await addMember(deps, creator, 'circle-1', 'mara');
		expect(f.memberships).toHaveLength(0);
	});
});

describe('addMembers', () => {
	it('adds every chosen contact, with the one role on each of them', async () => {
		const f = fakeRepo();
		const deps: CircleDeps = { circles: f.repo, ids: sequentialIds('m1', 'm2', 'm3'), clock };
		await addMembers(deps, creator, 'circle-1', ['mara', 'jonas', 'ida'], ' coach ');
		expect(f.memberships.map((m) => m.contactId)).toEqual(['mara', 'jonas', 'ida']);
		expect(f.memberships.every((m) => m.role === 'coach')).toBe(true);
		expect(f.memberships.every((m) => m.circleId === 'circle-1')).toBe(true);
	});

	it('adds a contact named twice only once', async () => {
		const f = fakeRepo();
		const deps: CircleDeps = { circles: f.repo, ids: sequentialIds('m1'), clock };
		await addMembers(deps, creator, 'circle-1', ['mara', 'mara']);
		expect(f.memberships).toHaveLength(1);
	});

	it('skips those already in the circle', async () => {
		const f = fakeRepo();
		f.setExists(true);
		const deps: CircleDeps = { circles: f.repo, ids: sequentialIds('m1'), clock };
		await addMembers(deps, creator, 'circle-1', ['mara', 'jonas']);
		expect(f.memberships).toHaveLength(0);
	});

	it('adds only the new people in a mixed pick, leaving an existing member’s role alone', async () => {
		const f = fakeRepo();
		f.setExistingMembers(['mara']);
		const deps: CircleDeps = { circles: f.repo, ids: sequentialIds('m1'), clock };
		await addMembers(deps, creator, 'circle-1', ['mara', 'jonas'], 'coach');
		// The positive control for the skip: jonas proves the call did run and did write.
		expect(f.memberships.map((m) => m.contactId)).toEqual(['jonas']);
		expect(f.memberships[0].role).toBe('coach');
	});
});

describe('setMembersRole', () => {
	const everyone = ['mara', 'jonas', 'ida'];

	it('gives every chosen member the one trimmed role, in a single write', async () => {
		const f = fakeRepo();
		const deps = roleDeps(f, everyone);
		await setMembersRole(deps, viewer, 'circle-1', everyone, ' coach ');
		expect(f.roleChanges).toEqual([
			{ circleId: 'circle-1', contactIds: everyone, role: 'coach', at: NOW }
		]);
	});

	it('takes the role away when it is blank', async () => {
		const f = fakeRepo();
		const deps = roleDeps(f, ['mara']);
		await setMembersRole(deps, viewer, 'circle-1', ['mara'], '   ');
		expect(f.roleChanges[0].role).toBeNull();
	});

	it('names each member once, even when the pick names one twice', async () => {
		const f = fakeRepo();
		const deps = roleDeps(f, everyone);
		await setMembersRole(deps, viewer, 'circle-1', ['mara', 'mara', 'jonas'], 'coach');
		expect(f.roleChanges[0].contactIds).toEqual(['mara', 'jonas']);
	});

	it('leaves out anyone the viewer cannot see in the circle, and keeps those they can', async () => {
		const f = fakeRepo();
		// `ghost` is not among the members this viewer may see (private, or not a member at all).
		const deps = roleDeps(f, ['mara', 'jonas']);
		await setMembersRole(deps, viewer, 'circle-1', ['mara', 'ghost', 'jonas'], 'coach');
		// The positive control: the two visible ones were written, so the call did run.
		expect(f.roleChanges[0].contactIds).toEqual(['mara', 'jonas']);
	});

	it('writes nothing when none of the pick is visible, or the pick is empty', async () => {
		const f = fakeRepo();
		const deps = roleDeps(f, ['mara']);
		await setMembersRole(deps, viewer, 'circle-1', ['ghost'], 'coach');
		await setMembersRole(deps, viewer, 'circle-1', [], 'coach');
		expect(f.roleChanges).toHaveLength(0);
		// Positive control: a visible member does get written on the same fake.
		await setMembersRole(deps, viewer, 'circle-1', ['mara'], 'coach');
		expect(f.roleChanges).toHaveLength(1);
	});
});

describe('removeMember', () => {
	/** The deps `removeMember` takes, with `visible` the members the viewer may see in circle-1. */
	function removal(visible: string[]) {
		const removed: [string, string][] = [];
		const deps = {
			circles: circleRepositoryWith({
				removeMembership: async (circleId, contactId) => void removed.push([circleId, contactId])
			}),
			memberships: inMemoryCircleMemberships(visible.map((id) => membership('circle-1', id)))
		};
		return { deps, removed };
	}

	it('takes a member the viewer can see out of the circle, and says so', async () => {
		const { deps, removed } = removal(['mara']);
		expect(await removeMember(deps, viewer, 'circle-1', 'mara')).toBe(true);
		expect(removed).toEqual([['circle-1', 'mara']]);
	});

	it('removes nothing the viewer cannot see in the circle, and says so', async () => {
		// `ghost` is private to someone else, or not a member; circle-2 is not one the viewer sees.
		const { deps, removed } = removal(['mara']);
		expect(await removeMember(deps, viewer, 'circle-1', 'ghost')).toBe(false);
		expect(await removeMember(deps, viewer, 'circle-2', 'mara')).toBe(false);
		expect(removed).toEqual([]);
	});
});

describe('suggestRoles', () => {
	it('ranks the roles already used in the circle by how common they are', () => {
		expect(suggestRoles(['student', 'teacher', 'student', 'student', 'teacher', 'coach'])).toEqual([
			'student',
			'teacher',
			'coach'
		]);
	});

	it('breaks ties alphabetically so the order is stable', () => {
		expect(suggestRoles(['captain', 'member', 'assistant'])).toEqual([
			'assistant',
			'captain',
			'member'
		]);
	});

	it('ignores members without a role and trims what is left', () => {
		expect(suggestRoles([null, '  member  ', '   ', 'member'])).toEqual(['member']);
	});

	it('folds spellings that differ only in case, keeping the most common one', () => {
		expect(suggestRoles(['Teacher', 'teacher', 'teacher'])).toEqual(['teacher']);
		expect(suggestRoles(['Teacher', 'Teacher', 'teacher'])).toEqual(['Teacher']);
	});
});

describe('groupMembersByRole', () => {
	const member = (name: string, role: string | null): MemberView => ({
		membershipId: `m-${name}`,
		contactId: `c-${name}`,
		displayName: name,
		avatarPhotoId: null,
		role,
		startDate: null,
		endDate: null
	});
	const shape = (members: MemberView[]) =>
		groupMembersByRole(members).map((g) => [g.role, g.members.map((m) => m.displayName)]);

	it('groups people under their role, the most common role first', () => {
		expect(
			shape([
				member('anna', 'teacher'),
				member('bert', 'student'),
				member('carl', 'student'),
				member('dora', 'coach')
			])
		).toEqual([
			['student', ['bert', 'carl']],
			['coach', ['dora']],
			['teacher', ['anna']]
		]);
	});

	it('keeps the given order of people inside a group', () => {
		expect(shape([member('dora', 'student'), member('anna', 'student')])).toEqual([
			['student', ['dora', 'anna']]
		]);
	});

	it('puts the people without a role last, under no role', () => {
		expect(shape([member('anna', null), member('bert', '   '), member('carl', 'coach')])).toEqual([
			['coach', ['carl']],
			[null, ['anna', 'bert']]
		]);
	});

	it('folds spellings that differ only in case under the most common one', () => {
		expect(
			shape([member('anna', 'Teacher'), member('bert', 'teacher'), member('carl', ' teacher ')])
		).toEqual([['teacher', ['anna', 'bert', 'carl']]]);
	});

	it('has no groups for an empty circle', () => {
		expect(groupMembersByRole([])).toEqual([]);
	});
});
