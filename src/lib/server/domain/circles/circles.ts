import type { Remover, Viewer } from '../../access/visibility';
import type { Clock } from '../../clock';
import type { IdGenerator } from '../../id';
import type { ActivityOf } from '../activity/activity';
import {
	BlankCircleNameError,
	CIRCLE_COLORS,
	readCircleDetails,
	type CircleColor,
	type CircleDetails,
	type CircleDetailsInput,
	type CircleKind,
	CircleGoneError
} from './circle-details';
import type { CircleDeletionFacts, DeletedCirclePhotoFiles } from './delete-circle';
import { addMember } from './members';
import type { CircleMembershipReads } from './memberships';
import { CircleParentGoneError } from './nesting';

// Circles: shared contexts people belong to over a period, distinct from tags (docs/dev/02 §2.4.2).

// Re-exported because most callers think of the vocabularies as the circle's.
export {
	CIRCLE_COLORS,
	CIRCLE_KINDS,
	resolveCircleColor,
	resolveCircleKind,
	type CircleColor,
	type CircleDetails,
	type CircleDetailsInput,
	type CircleKind
} from './circle-details';

/** A random colour not yet used, or any if all are; `rng` is injected so a test pins the pick. */
export function suggestCircleColor(usedColors: readonly string[], rng: () => number): CircleColor {
	const used = new Set(usedColors);
	const free = CIRCLE_COLORS.filter((c) => !used.has(c));
	const pool = free.length > 0 ? free : CIRCLE_COLORS;
	return pool[Math.floor(rng() * pool.length)];
}

export interface Circle extends CircleDetails {
	id: string;
	householdId: string;
	createdBy: string;
	visibility: 'shared' | 'private';
}

export interface NewCircle extends Circle {
	/** The circle it belongs to (docs/dev/02 §2.4.2); null stands on its own. */
	parentCircleId: string | null;
	createdAt: number;
	updatedAt: number;
}

/** How many faces a circle card shows before it says "+n". */
export const CIRCLE_PREVIEW_SIZE = 4;

/** A member as a circle card shows them: a face and a name. */
export interface MemberPreview {
	contactId: string;
	displayName: string;
	avatarPhotoId: string | null;
}

/** A circle as the overview lists it: with how many, and which faces, the viewer may see. */
export interface CircleWithCount extends Circle {
	memberCount: number;
	/** The first `CIRCLE_PREVIEW_SIZE` visible members by name (docs/dev/05 §5.5). */
	preview: MemberPreview[];
}

export interface NewMembership {
	id: string;
	circleId: string;
	contactId: string;
	role: string | null;
	createdBy: string;
	createdAt: number;
	updatedAt: number;
}

/** A member of a circle, as shown on the circle detail page. */
export interface MemberView {
	membershipId: string;
	contactId: string;
	displayName: string;
	avatarPhotoId: string | null;
	role: string | null;
	/** The membership's own period; null ends follow the circle's. */
	startDate: string | null;
	endDate: string | null;
}

/** A circle a contact belongs to, as shown on the contact profile. */
export interface ContactCircleView {
	membershipId: string;
	circleId: string;
	name: string;
	kind: CircleKind;
	color: CircleColor;
	role: string | null;
}

/** One membership's role, as the role suggestions read them: which circle, which role. */
export interface CircleRoleUse {
	circleName: string;
	role: string | null;
}

/** One role renamed across these memberships and photos; the use-case chose them, the adapter only writes. */
export interface RoleRename {
	circleId: string;
	contactIds: readonly string[];
	photoIds: readonly string[];
	role: string;
	updatedAt: number;
}

/** A circle's writes and the one-circle reads they rest on; the lists are read models. */
export interface CircleRepository {
	insert(circle: NewCircle): Promise<void>;
	findByNameVisibleTo(viewer: Viewer, name: string): Promise<Circle | null>;
	getVisibleTo(viewer: Viewer, circleId: string): Promise<Circle | null>;
	/** Inserts the not-yet members in one transaction, the skip decided inside it; an existing member keeps their role. */
	addMemberships(memberships: readonly NewMembership[]): Promise<void>;
	removeMembership(circleId: string, contactId: string): Promise<void>;
	/** Gives `role` (null clears) to those of `contactIds` in the circle, in one transaction; others are not joined. */
	setRoles(
		circleId: string,
		contactIds: readonly string[],
		role: string | null,
		updatedAt: number
	): Promise<void>;
	/** Renames a role across memberships and photos in one transaction, never touching other circles' rows. */
	renameRole(change: RoleRename): Promise<void>;
	/** Gives the circle `details` if `viewer` sees it; false means not visible, or gone. */
	update(
		viewer: Viewer,
		circleId: string,
		details: CircleDetails,
		updatedAt: number
	): Promise<boolean>;
	/** Sets the parent if `viewer` sees the circle (the move's validity is `planCircleMove`'s); false means not visible, or gone. */
	setParent(
		viewer: Viewer,
		circleId: string,
		parentId: string | null,
		updatedAt: number
	): Promise<boolean>;
	/** What deleting would take, if `remover` may (`circleDeletableBy`), else null; counts what they cannot see too. */
	readDeletion(remover: Remover, circleId: string): Promise<CircleDeletionFacts | null>;
	/** Deletes the circle in one transaction if `remover` may, logging `audit`; answers the photo files to unlink after commit, or null. */
	deleteDeletable(
		remover: Remover,
		circleId: string,
		audit: ActivityOf<'circle.deleted'>
	): Promise<DeletedCirclePhotoFiles[] | null>;
}

export interface CircleDeps {
	circles: CircleRepository;
	ids: IdGenerator;
	clock: Clock;
}

/** Re-roling members: who is in the circle decides whom the write may touch. */
export interface MemberRoleDeps {
	circles: Pick<CircleRepository, 'setRoles'>;
	memberships: Pick<CircleMembershipReads, 'listMembersVisibleTo'>;
	clock: Clock;
}

/** Taking someone out of a circle: who is in it, as the viewer sees it, decides whom it may touch. */
export interface MemberRemovalDeps {
	circles: Pick<CircleRepository, 'removeMembership'>;
	memberships: Pick<CircleMembershipReads, 'listMembersVisibleTo'>;
}

export interface CircleCreator {
	userId: string;
	householdId: string;
	defaultVisibility: 'shared' | 'private';
}

export interface CreateCircleInput extends CircleDetailsInput {
	visibility?: 'shared' | 'private';
	/** The circle the new one belongs to, which the creator must see; none when left out. */
	parentId?: string | null;
}

/** Creates a circle; a parent must be one the creator sees, and a new circle cannot close a loop; details are checked as editing checks them (`readCircleDetails`), and visibility defaults to the creator's default. */
export async function createCircle(
	deps: CircleDeps,
	creator: CircleCreator,
	input: CreateCircleInput
): Promise<string> {
	const details = readCircleDetails(input);
	const parentCircleId = input.parentId ?? null;
	if (parentCircleId !== null) {
		const viewer = { id: creator.userId, householdId: creator.householdId };
		if (!(await deps.circles.getVisibleTo(viewer, parentCircleId))) {
			throw new CircleParentGoneError();
		}
	}

	const now = deps.clock.now();
	const id = deps.ids.next();
	await deps.circles.insert({
		id,
		householdId: creator.householdId,
		createdBy: creator.userId,
		visibility: input.visibility ?? creator.defaultVisibility,
		...details,
		parentCircleId,
		createdAt: now,
		updatedAt: now
	});
	return id;
}

/** Joins a contact to a visible circle by name, creating it if needed; idempotent. Returns the circle id. `circleId` names the one meant, which is then never created. */
export async function joinCircleByName(
	deps: CircleDeps,
	creator: CircleCreator,
	contactId: string,
	circleName: string,
	role?: string | null,
	circleId?: string
): Promise<string> {
	const name = circleName.trim();
	if (name === '') throw new BlankCircleNameError();

	const viewer = { id: creator.userId, householdId: creator.householdId };
	const existing =
		circleId === undefined
			? await deps.circles.findByNameVisibleTo(viewer, name)
			: await deps.circles.getVisibleTo(viewer, circleId);
	if (circleId !== undefined && !existing) throw new CircleGoneError();
	const joined = existing?.id ?? (await createCircle(deps, creator, { name }));
	await addMember(deps, creator, joined, contactId, role);
	return joined;
}

export async function getCircle(
	deps: Pick<CircleDeps, 'circles'>,
	viewer: Viewer,
	circleId: string
): Promise<Circle | null> {
	return deps.circles.getVisibleTo(viewer, circleId);
}
