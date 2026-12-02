import { roleKey } from '../../../circles/role-key';
import { TranslatableError } from '../../../i18n/translatable';
import { phrase } from '../../../i18n/phrase';
import type { Viewer } from '../../access/visibility';
import type { Clock } from '../../clock';
import type { CirclePhotoRepository } from './circle-photos';
import type { CircleRepository } from './circles';
import type { CircleMembershipReads } from './memberships';

// A role is free text, so a rename rewrites every visible membership and photo of this one circle carrying it, folded by case.

/** A role cannot be renamed to nothing; taking roles away is the selection bar's job. */
export class BlankRoleNameError extends TranslatableError {
	constructor() {
		super(phrase('errors.circle.roleNameBlank'), 'BlankRoleNameError');
	}
}

export interface RenameRoleDeps {
	circles: Pick<CircleRepository, 'renameRole'>;
	memberships: Pick<CircleMembershipReads, 'listMembersVisibleTo'>;
	circlePhotos: Pick<CirclePhotoRepository, 'listVisible'>;
	clock: Clock;
}

/** Renames a role on visible members and photos; other spellings of `to` take it as typed, merging the groups. Blank `from` renames nothing. */
export async function renameCircleRole(
	deps: RenameRoleDeps,
	viewer: Viewer,
	input: { circleId: string; from: string; to: string }
): Promise<void> {
	const role = input.to.trim();
	if (role === '') throw new BlankRoleNameError();
	const fromKey = roleKey(input.from);
	if (fromKey === null) return;

	const keys = new Set([fromKey, roleKey(role)]);
	const carries = (r: string | null) => {
		const key = roleKey(r);
		return key !== null && keys.has(key);
	};
	const [members, photos] = await Promise.all([
		deps.memberships.listMembersVisibleTo(viewer, input.circleId),
		deps.circlePhotos.listVisible(viewer, input.circleId)
	]);
	// Only the old role decides whether there is anything to rename; the target alone is not one.
	const renamed = (r: string | null) => roleKey(r) === fromKey;
	if (!members.some((m) => renamed(m.role)) && !photos.some((p) => renamed(p.role))) return;

	await deps.circles.renameRole({
		circleId: input.circleId,
		contactIds: members.filter((m) => carries(m.role)).map((m) => m.contactId),
		photoIds: photos.filter((p) => carries(p.role)).map((p) => p.id),
		role,
		updatedAt: deps.clock.now()
	});
}
