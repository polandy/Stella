import { circleNameKey } from '../../../circles/name-key';
import type { Viewer } from '../../access/visibility';
import { suggestRoles } from './role-groups';
import type { CircleRoleUse, ContactCircleView, MemberView } from './circles';

// A membership is visible only when both its circle and its contact are (docs/dev/03 §3.7).

/** The memberships, read through the access layer. */
export interface CircleMembershipReads {
	/** One circle's members, by name. */
	listMembersVisibleTo(viewer: Viewer, circleId: string): Promise<MemberView[]>;
	/** The circles one person is in, by name. */
	listForContactVisibleTo(viewer: Viewer, contactId: string): Promise<ContactCircleView[]>;
	/** Every visible membership's role, with the name of the circle it belongs to. */
	listRoleUsesVisibleTo(viewer: Viewer): Promise<CircleRoleUse[]>;
}

export interface CircleMembershipDeps {
	memberships: CircleMembershipReads;
}

export async function listMembers(
	deps: CircleMembershipDeps,
	viewer: Viewer,
	circleId: string
): Promise<MemberView[]> {
	return deps.memberships.listMembersVisibleTo(viewer, circleId);
}

export async function listCirclesForContact(
	deps: CircleMembershipDeps,
	viewer: Viewer,
	contactId: string
): Promise<ContactCircleView[]> {
	return deps.memberships.listForContactVisibleTo(viewer, contactId);
}

/** Roles used per circle for the join-by-name flow, keyed by {@link circleNameKey} as the field looks them up. */
export async function listRoleSuggestionsByCircleName(
	deps: CircleMembershipDeps,
	viewer: Viewer
): Promise<Record<string, string[]>> {
	const uses = await deps.memberships.listRoleUsesVisibleTo(viewer);
	const rolesByName = new Map<string, string[]>();
	for (const use of uses) {
		const key = circleNameKey(use.circleName);
		const roles = rolesByName.get(key) ?? [];
		if (use.role !== null) roles.push(use.role);
		rolesByName.set(key, roles);
	}
	const suggestions: Record<string, string[]> = {};
	for (const [name, roles] of rolesByName) {
		const ranked = suggestRoles(roles);
		if (ranked.length > 0) suggestions[name] = ranked;
	}
	return suggestions;
}
