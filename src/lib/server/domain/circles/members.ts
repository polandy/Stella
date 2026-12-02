import type { Viewer } from '../../access/visibility';
import type { CircleCreator, CircleDeps, MemberRemovalDeps, MemberRoleDeps } from './circles';

const orNull = (value?: string | null): string | null => {
	const trimmed = (value ?? '').trim();
	return trimmed.length > 0 ? trimmed : null;
};

/** Add a contact to an existing circle (the circle-detail flow). Idempotent. */
export async function addMember(
	deps: CircleDeps,
	creator: Pick<CircleCreator, 'userId'>,
	circleId: string,
	contactId: string,
	role?: string | null
): Promise<void> {
	await addMembers(deps, creator, circleId, [contactId], role);
}

/** Adds several contacts in one transaction; someone already in keeps their role, so this never re-roles; a given role applies to every one, and someone named twice joins once. */
export async function addMembers(
	deps: CircleDeps,
	creator: Pick<CircleCreator, 'userId'>,
	circleId: string,
	contactIds: readonly string[],
	role?: string | null
): Promise<void> {
	const now = deps.clock.now();
	const memberRole = orNull(role);
	const memberships = [...new Set(contactIds)].map((contactId) => ({
		id: deps.ids.next(),
		circleId,
		contactId,
		role: memberRole,
		createdBy: creator.userId,
		createdAt: now,
		updatedAt: now
	}));
	await deps.circles.addMemberships(memberships);
}

/** Gives several members one role, or none when blank; only members the viewer sees in this circle are touched (docs/dev/03 §3.7). */
export async function setMembersRole(
	deps: MemberRoleDeps,
	viewer: Viewer,
	circleId: string,
	contactIds: readonly string[],
	role: string | null | undefined
): Promise<void> {
	const visible = new Set(
		(await deps.memberships.listMembersVisibleTo(viewer, circleId)).map((m) => m.contactId)
	);
	const chosen = [...new Set(contactIds)].filter((id) => visible.has(id));
	if (chosen.length === 0) return;
	await deps.circles.setRoles(circleId, chosen, orNull(role), deps.clock.now());
}

/** Takes one person out, only when the viewer sees both circle and contact (docs/dev/03 §3.7); answers whether anyone was removed. */
export async function removeMember(
	deps: MemberRemovalDeps,
	viewer: Viewer,
	circleId: string,
	contactId: string
): Promise<boolean> {
	const members = await deps.memberships.listMembersVisibleTo(viewer, circleId);
	if (!members.some((m) => m.contactId === contactId)) return false;
	await deps.circles.removeMembership(circleId, contactId);
	return true;
}
